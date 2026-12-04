/**
 * 生图接入面板（P11）：挂在「模型助手」页签下，形态对齐 dsh-media-desk。
 *
 * 只读 `GET /media` 的脱敏视图（`hasKey` 而不是明文），写走 `PATCH /media`；
 * 「检测」走 `/media/probe`，逐项说明哪一环没配好。密钥空串=不改，清除要显式走
 * `clearKey`——与宿主里的 media-desk 保持同一套语义，避免用户两种习惯打架。
 *
 * 结构：`useImageForm` 管状态与三个动作，`renderForm` 只排版；动作函数放在模块级，
 * 便于单测直接覆盖而不用挂 React。
 */

import { IMAGE_PROTOCOLS, IMAGE_SOURCES, type ImageSettingsView } from '../../shared/settings.js'
import type { FetchLike, ReactApi, Translate } from '../types.js'
import { API_PREFIX } from '../../shared/api-paths.js'

const API = API_PREFIX

/** 面板依赖：React、翻译与可注入 fetch（测试用）。 */
export interface ImagePanelDeps {
  React: ReactApi
  t: Translate
  fetchImpl: FetchLike
}

/** 本地草稿：视图字段 + 一次性的密钥输入（不参与回显）。 */
type ImageDraft = ImageSettingsView & { apiKey: string }

const SOURCE_LABEL: Record<string, string> = { http: 'HTTP 直连', tool: '宿主工具' }
const PROTOCOL_LABEL: Record<string, string> = { openai: 'OpenAI 兼容', bailian: '阿里云百炼', wan: '百炼万相（异步）' }

interface ProbeView {
  ok: boolean
  checks: { endpoint: boolean; model: boolean; key: boolean; enabled: boolean }
  reason: string | null
}

function toDraft(view: ImageSettingsView): ImageDraft {
  return { ...view, apiKey: '' }
}

/**
 * 把草稿折成 PATCH 载荷。
 *
 * 密钥只在用户真的输入了才带上——空串是"不改"，清除要另走 `clearKey`。
 * 单独抽出来是为了能脱离 React 直接测这条语义。
 */
export function imagePatchOf(draft: ImageDraft): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    enabled: draft.enabled,
    source: draft.source,
    protocol: draft.protocol,
    baseUrl: draft.baseUrl,
    model: draft.model,
    size: draft.size,
    quality: draft.quality,
  }
  const key = draft.apiKey.trim()
  if (key !== '') payload.apiKey = key
  return payload
}

/** 取 body 里的 `data`；失败返回 null，交给调用方显示错误，不吞掉。 */
async function readData<T>(fetchImpl: FetchLike, path: string, init?: Record<string, unknown>): Promise<T | null> {
  const response = await fetchImpl(`${API}${path}`, init as never)
  if (!response.ok) return null
  const body = (await response.json()) as { ok?: boolean; data?: T }
  return body.ok === true && body.data !== undefined ? body.data : null
}

function field(el: ReactApi['createElement'], label: string, control: unknown): unknown {
  return el('label', { className: 'dsd-set2-field' }, el('span', null, label), control)
}

function textInput(el: ReactApi['createElement'], value: string, placeholder: string, onChange: (value: string) => void): unknown {
  return el('input', {
    className: 'dsd-new-input',
    value,
    placeholder,
    onChange: (event: Record<string, unknown>) => onChange(String((event.target as { value?: string } | undefined)?.value ?? '')),
  })
}

function picker(el: ReactApi['createElement'], value: string, options: Array<{ id: string; label: string }>, onChange: (value: string) => void): unknown {
  return el(
    'select',
    {
      className: 'dsd-new-input',
      value,
      onChange: (event: Record<string, unknown>) => onChange(String((event.target as { value?: string } | undefined)?.value ?? value)),
    },
    ...options.map(item => el('option', { key: item.id, value: item.id }, item.label)),
  )
}

/** 检测结果折成一行 ✓/✗；未检测过返回 null。 */
function probeText(t: Translate, probe: ProbeView | null): string | null {
  if (probe === null) return null
  const mark = (value: boolean): string => (value ? '✓' : '✗')
  const parts = [
    `endpoint ${mark(probe.checks.endpoint)}`,
    `model ${mark(probe.checks.model)}`,
    `key ${mark(probe.checks.key)}`,
    `enabled ${mark(probe.checks.enabled)}`,
  ]
  return `${mark(probe.ok)} ${t('set2.image.probe')}：${parts.join(' · ')}`
}

interface FormSets {
  setDraft: (value: ImageDraft | null) => void
  setProbe: (value: ProbeView | null) => void
  setNotice: (value: string) => void
  setBusy: (value: boolean) => void
}

/** 保存：读回脱敏视图并回填草稿；失败只提示，不改本地状态。 */
async function saveDraft(deps: ImagePanelDeps, draft: ImageDraft, sets: FormSets): Promise<void> {
  sets.setBusy(true)
  sets.setNotice('')
  try {
    const next = await readData<ImageSettingsView>(deps.fetchImpl, '/media', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(imagePatchOf(draft)),
    })
    if (next === null) sets.setNotice(deps.t('set2.image.saveFail'))
    else {
      sets.setDraft(toDraft(next))
      sets.setNotice(deps.t('set2.image.saved'))
    }
  } catch (error: unknown) {
    sets.setNotice(error instanceof Error ? error.message : String(error))
  } finally {
    sets.setBusy(false)
  }
}

/** 清除密钥：走显式 `clearKey`，与"空串不改"区分开。 */
async function clearStoredKey(deps: ImagePanelDeps, sets: FormSets): Promise<void> {
  sets.setBusy(true)
  try {
    const next = await readData<ImageSettingsView>(deps.fetchImpl, '/media', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ clearKey: true }),
    })
    if (next !== null) {
      sets.setDraft(toDraft(next))
      sets.setNotice(deps.t('set2.image.cleared'))
    }
  } finally {
    sets.setBusy(false)
  }
}

/** 检测：只跑一次 `/media/probe`，结果留在状态里。 */
async function runCheck(deps: ImagePanelDeps, sets: FormSets): Promise<void> {
  sets.setBusy(true)
  try {
    sets.setProbe(await readData<ProbeView>(deps.fetchImpl, '/media/probe', { method: 'POST' }))
  } finally {
    sets.setBusy(false)
  }
}

interface FormState {
  draft: ImageDraft | null
  probe: ProbeView | null
  notice: string
  busy: boolean
  patch: (value: Partial<ImageDraft>) => void
  save: () => void
  clearKey: () => void
  detect: () => void
}

function useImageForm(deps: ImagePanelDeps): FormState {
  const React = deps.React
  const [draft, setDraft] = React.useState<ImageDraft | null>(null)
  const [probe, setProbe] = React.useState<ProbeView | null>(null)
  const [notice, setNotice] = React.useState<string>('')
  const [busy, setBusy] = React.useState<boolean>(false)
  const sets: FormSets = { setDraft, setProbe, setNotice, setBusy }

  React.useEffect(() => {
    let alive = true
    void readData<ImageSettingsView>(deps.fetchImpl, '/media', { cache: 'no-store' })
      .then(view => {
        if (alive && view !== null) setDraft(toDraft(view))
      })
      .catch(() => {
        if (alive) setNotice(deps.t('set2.image.loadFail'))
      })
    return () => {
      alive = false
    }
  }, [])

  return {
    draft,
    probe,
    notice,
    busy,
    patch: value => setDraft(current => (current === null ? current : { ...current, ...value })),
    save: () => {
      if (draft !== null) void saveDraft(deps, draft, sets)
    },
    clearKey: () => void clearStoredKey(deps, sets),
    detect: () => void runCheck(deps, sets),
  }
}

function renderForm(deps: ImagePanelDeps, state: FormState, draft: ImageDraft): unknown {
  const el = deps.React.createElement
  const t = deps.t
  const patch = state.patch
  const check = probeText(t, state.probe)
  return el(
    'div',
    { className: 'dsd-set2-image' },
    el(
      'label',
      { className: 'dsd-set2-check' },
      el('input', {
        type: 'checkbox',
        checked: draft.enabled,
        onChange: (event: Record<string, unknown>) => patch({ enabled: (event.target as { checked?: boolean } | undefined)?.checked === true }),
      }),
      el('span', null, t('set2.image.enabled')),
    ),
    field(el, t('set2.image.source'), picker(el, draft.source, IMAGE_SOURCES.map(id => ({ id, label: SOURCE_LABEL[id] ?? id })), value => patch({ source: value as ImageDraft['source'] }))),
    field(el, t('set2.image.protocol'), picker(el, draft.protocol, IMAGE_PROTOCOLS.map(id => ({ id, label: PROTOCOL_LABEL[id] ?? id })), value => patch({ protocol: value as ImageDraft['protocol'] }))),
    field(el, t('set2.image.baseUrl'), textInput(el, draft.baseUrl, 'https://api.example.com/v1', value => patch({ baseUrl: value }))),
    field(el, t('set2.image.model'), textInput(el, draft.model, 'gpt-image-1 / qwen-image', value => patch({ model: value }))),
    field(el, t('set2.image.size'), textInput(el, draft.size, '1536x1024', value => patch({ size: value }))),
    field(el, t('set2.image.key'), textInput(el, draft.apiKey, draft.hasKey ? t('set2.image.key.saved') : t('set2.image.key.none'), value => patch({ apiKey: value }))),
    el(
      'div',
      { className: 'dsd-set2-actions' },
      el('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', disabled: state.busy, onClick: state.save }, t('set2.image.save')),
      el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', disabled: state.busy || !draft.hasKey, onClick: state.clearKey }, t('set2.image.clear')),
      el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', disabled: state.busy, onClick: state.detect }, t('set2.image.detect')),
    ),
    state.notice === '' ? null : el('p', { className: 'dsd-set2-note' }, state.notice),
    check === null ? null : el('p', { className: 'dsd-set2-note', role: 'status' }, check),
    el('p', { className: 'dsd-set2-note' }, t('set2.image.hint')),
  )
}

/**
 * 创建生图接入面板。
 *
 * @param deps - React、翻译与 fetch。
 */
export function createImagePanel(deps: ImagePanelDeps): unknown {
  return function ImagePanel(): unknown {
    const state = useImageForm(deps)
    if (state.draft === null) {
      return deps.React.createElement('p', { className: 'dsd-set2-note' }, state.notice === '' ? deps.t('set2.image.loading') : state.notice)
    }
    return renderForm(deps, state, state.draft)
  }
}
