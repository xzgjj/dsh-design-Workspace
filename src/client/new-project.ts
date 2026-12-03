/**
 * 共用「新建」弹窗（S2 / S3）：同一壳，字段按 kind 切换。
 *
 * - `kind=ppt`：来源三页签（蓝图/大纲 · 导入 Excel/Word/PDF · 导入 PPTX 刷新）、
 *   标题、范式契约、行业蓝图、视觉主题、Markdown 大纲、参考 pptx；
 * - `kind=page|card|text`：brief、风格、画幅/字数、参考素材。
 *
 * 纯函数 `buildNewProjectRequest` 负责校验与归一化，页面只负责"拿到 req 去建工程"，
 * 这样三个工位点"新建"走的是同一段判断，不会各写一套。
 */

import type { ProjectKind } from '../shared/contract.js'
import { PAGE_STYLES } from '../shared/web-page.js'
import { DENSITY_LABELS, type DesignPrefs } from './design-prefs.js'
import type { ReactApi, Translate } from './types.js'

export type NewSource = 'blueprint' | 'import' | 'pptx'

export interface NewProjectFields {
  kind: ProjectKind
  source: NewSource
  title: string
  /** 一句话目标（网页/卡片/文字必填，PPT 可并入大纲）。 */
  brief: string
  /** Markdown 大纲或要点。 */
  outline: string
  themeId: string
  blueprintId: string
  templateId: string
  styleId: string
  aspect: string
  words: number
  /** 参考文件路径（导入 Excel/Word/PDF 或 pptx）。 */
  file: string
}

export interface NewProjectRequest {
  kind: ProjectKind
  title: string
  source: NewSource
  brief: string
  outline: string[]
  themeId: string
  blueprintId: string
  templateId: string
  styleId: string
  aspect: string
  words: number
  file: string | null
}

const ASPECTS: Record<ProjectKind, string> = { ppt: '16:9', page: '16:9', card: '3:4', text: '16:9' }
const WORDS: Record<ProjectKind, number> = { ppt: 0, page: 0, card: 120, text: 600 }

/** 按 kind 与偏好给出一份合理默认；用户改过的字段不会被这里覆盖（弹窗内保留本地状态）。 */
export function defaultFields(kind: ProjectKind, prefs: DesignPrefs, density: string = prefs.density): NewProjectFields {
  return {
    kind,
    source: 'blueprint',
    title: '',
    brief: '',
    outline: '',
    themeId: kind === 'ppt' ? prefs.pptTheme : 'default',
    blueprintId: 'auto',
    templateId: density,
    styleId: prefs.pageStyle,
    aspect: ASPECTS[kind],
    words: WORDS[kind],
    file: '',
  }
}

/**
 * 解析大纲：优先 `##` 标题，其次 `- ` 列表项；都为空时按空行切段。
 *
 * @param markdown - 用户粘贴的 Markdown / 要点。
 */
export function parseOutline(markdown: string): string[] {
  const lines = markdown.split(/\r?\n/)
  const sections = lines.map(line => /^\s*##\s+(.+)$/.exec(line)?.[1]?.trim() ?? '').filter(text => text !== '')
  if (sections.length > 0) return sections.slice(0, 20)
  const bullets = lines.map(line => /^\s*[-*]\s+(.+)$/.exec(line)?.[1]?.trim() ?? '').filter(text => text !== '')
  if (bullets.length > 0) return bullets.slice(0, 20)
  return markdown.split(/\n{2,}/).map(item => item.replace(/^#+\s*/, '').trim()).filter(item => item !== '').slice(0, 20)
}

/**
 * 校验并归一化。
 *
 * @param fields - 弹窗当前值。
 * @returns `ok=true` 时带归一化请求；否则带一句可直接展示的原因。
 */
export function buildNewProjectRequest(fields: NewProjectFields): { ok: true; value: NewProjectRequest } | { ok: false; error: string } {
  const title = fields.title.trim()
  if (title === '') return { ok: false, error: '先起一个标题，作品库里才好找' }
  if (fields.kind === 'ppt' && fields.source !== 'blueprint' && fields.file.trim() === '') {
    return { ok: false, error: '导入来源需要给出文件路径' }
  }
  if ((fields.kind === 'page' || fields.kind === 'card') && fields.brief.trim() === '' && parseOutline(fields.outline).length === 0) {
    return { ok: false, error: '写一句话目标，或至少给一段大纲' }
  }
  if (fields.kind === 'text' && fields.brief.trim() === '' && fields.outline.trim() === '') {
    return { ok: false, error: '文字工位需要原文或改写目标' }
  }
  return {
    ok: true,
    value: {
      kind: fields.kind,
      title,
      source: fields.source,
      brief: fields.brief.trim(),
      outline: parseOutline(fields.outline),
      themeId: fields.themeId,
      blueprintId: fields.blueprintId,
      templateId: fields.templateId,
      styleId: fields.styleId,
      aspect: fields.aspect,
      words: fields.words,
      file: fields.file.trim() === '' ? null : fields.file.trim(),
    },
  }
}

/** 示例：新建弹窗的"填入示例大纲"用，避免用户面对空框发呆。 */
export const SAMPLE_OUTLINE = ['## 核心结论句（自动识别指标升级 KPI 卡片）', '- **关键指标**：达成 118%', '', '## 痛点与对策对比', '- 原流程耗时高：上线自动化门禁缩短 50%'].join('\n')

export interface NewProjectDialogDeps {
  React: ReactApi
  t: Translate
  kind: ProjectKind
  prefs: DesignPrefs
  /** 主题/蓝图/范本清单；未接通时只给"自动"。 */
  styles?: { themes: Array<{ id: string; name: string }>; blueprints: Array<{ id: string; name: string }>; templates: Array<{ id: string; name: string }>; available: boolean }
  onCreate: (request: NewProjectRequest) => void
  onClose: () => void
}

/**
 * 对话框组件。
 *
 * @param deps - React、翻译、偏好、样式清单与回调。
 */
export function createNewProjectDialog(deps: NewProjectDialogDeps) {
  return function NewProjectDialog(): unknown {
    const { React, t } = deps
    const [fields, setFields] = React.useState<NewProjectFields>(defaultFields(deps.kind, deps.prefs))
    const [error, setError] = React.useState('')
    const patch = (value: Partial<NewProjectFields>): void => setFields(current => ({ ...current, ...value }))
    const isPpt = fields.kind === 'ppt'
    const submit = (): void => {
      const checked = buildNewProjectRequest(fields)
      if (checked.ok !== true) {
        setError(checked.error)
        return
      }
      deps.onCreate(checked.value)
    }
    const el = React.createElement
    const tab = (id: NewSource, label: string): unknown => el('button', {
      key: id,
      type: 'button',
      className: 'dsd-new-tab',
      'data-active': String(fields.source === id),
      onClick: () => patch({ source: id }),
    }, label)

    const title = el('label', { className: 'dsd-new-field' },
      el('span', { className: 'dsd-new-label' }, t(isPpt ? 'new.title.ppt' : 'new.title')),
      el('input', {
        className: 'dsd-new-input',
        value: fields.title,
        placeholder: isPpt ? '例：2026 Q4 研发效能复盘与规划' : '例：新品落地页',
        onChange: (event: Record<string, unknown>) => patch({ title: String((event.target as { value?: string } | undefined)?.value ?? '') }),
      }),
    )

    const pptFields = [
      el('div', { className: 'dsd-new-row', key: 'blueprint' },
        el('label', { className: 'dsd-new-field' },
          el('span', { className: 'dsd-new-label' }, t('new.blueprint')),
          select(el, fields.blueprintId, [{ id: 'auto', name: t('new.blueprint.auto') }, ...(deps.styles?.blueprints ?? []).map(item => ({ id: item.id, name: item.name }))], value => patch({ blueprintId: value })),
        ),
        el('label', { className: 'dsd-new-field' },
          el('span', { className: 'dsd-new-label' }, t('new.template')),
          select(el, fields.templateId, Object.entries(DENSITY_LABELS).map(([id, name]) => ({ id, name })), value => patch({ templateId: value })),
        ),
      ),
      el('label', { className: 'dsd-new-field', key: 'theme' },
        el('span', { className: 'dsd-new-label' }, t('new.theme')),
        select(el, fields.themeId, [{ id: 'default', name: t('new.theme.auto') }, ...(deps.styles?.themes ?? []).map(item => ({ id: item.id, name: item.name }))], value => patch({ themeId: value })),
      ),
      el('label', { className: 'dsd-new-field', key: 'outline' },
        el('span', { className: 'dsd-new-label' }, t('new.outline')),
        el('textarea', {
          className: 'dsd-new-input dsd-new-area',
          rows: 6,
          value: fields.outline,
          placeholder: '## 分页标题\n- 要点',
          onChange: (event: Record<string, unknown>) => patch({ outline: String((event.target as { value?: string } | undefined)?.value ?? '') }),
        }),
        el('button', { type: 'button', className: 'dsd-new-link', onClick: () => patch({ outline: SAMPLE_OUTLINE }) }, t('new.outline.sample')),
      ),
      el('label', { className: 'dsd-new-field', key: 'file' },
        el('span', { className: 'dsd-new-label' }, t('new.file')),
        el('input', {
          className: 'dsd-new-input',
          value: fields.file,
          placeholder: t('new.file.placeholder'),
          onChange: (event: Record<string, unknown>) => patch({ file: String((event.target as { value?: string } | undefined)?.value ?? '') }),
        }),
      ),
    ]

    const stationFields = [
      el('label', { className: 'dsd-new-field', key: 'brief' },
        el('span', { className: 'dsd-new-label' }, t('new.brief')),
        el('textarea', {
          className: 'dsd-new-input dsd-new-area',
          rows: 3,
          value: fields.brief,
          placeholder: t('new.brief.placeholder'),
          onChange: (event: Record<string, unknown>) => patch({ brief: String((event.target as { value?: string } | undefined)?.value ?? '') }),
        }),
      ),
      el('div', { className: 'dsd-new-row', key: 'style' },
        el('label', { className: 'dsd-new-field' },
          el('span', { className: 'dsd-new-label' }, t('new.style')),
          select(el, fields.styleId, PAGE_STYLES.map(style => ({ id: style.id, name: style.label })), value => patch({ styleId: value })),
        ),
        el('label', { className: 'dsd-new-field' },
          el('span', { className: 'dsd-new-label' }, fields.kind === 'text' ? t('new.words') : t('new.aspect')),
          fields.kind === 'text'
            ? el('input', {
                className: 'dsd-new-input',
                type: 'number',
                value: String(fields.words),
                onChange: (event: Record<string, unknown>) => patch({ words: Number((event.target as { value?: string } | undefined)?.value ?? 0) }),
              })
            : select(el, fields.aspect, [{ id: '16:9', name: '16:9' }, { id: '4:5', name: '4:5' }, { id: '1:1', name: '1:1' }, { id: '3:4', name: '3:4' }], value => patch({ aspect: value })),
        ),
      ),
      el('label', { className: 'dsd-new-field', key: 'ref' },
        el('span', { className: 'dsd-new-label' }, t('new.ref')),
        el('input', {
          className: 'dsd-new-input',
          value: fields.file,
          placeholder: t('new.ref.placeholder'),
          onChange: (event: Record<string, unknown>) => patch({ file: String((event.target as { value?: string } | undefined)?.value ?? '') }),
        }),
      ),
    ]

    return el('div', { className: 'dsd-new-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dsd-new-title' },
      el('div', { className: 'dsd-new-card' },
        el('header', { className: 'dsd-new-head' },
          el('h2', { id: 'dsd-new-title' }, t(isPpt ? 'new.head.ppt' : 'new.head.station')),
          el('button', { type: 'button', className: 'dsd-icon-btn', onClick: deps.onClose, 'aria-label': t('new.close') }, '×'),
        ),
        isPpt
          ? el('div', { className: 'dsd-new-tabs', role: 'tablist' },
              tab('blueprint', t('new.tab.blueprint')),
              tab('import', t('new.tab.import')),
              tab('pptx', t('new.tab.pptx')),
            )
          : null,
        el('p', { className: 'dsd-new-hint' }, t(isPpt ? 'new.hint.ppt' : 'new.hint.station')),
        el('div', { className: 'dsd-new-body' }, title, ...(isPpt ? pptFields : stationFields)),
        error === '' ? null : el('p', { className: 'dsd-error', role: 'alert' }, error),
        el('footer', { className: 'dsd-new-foot' },
          el('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', onClick: submit }, t(isPpt ? 'new.submit.ppt' : 'new.submit')),
          el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: deps.onClose }, t('new.cancel')),
        ),
      ),
    )
  }
}

function select(
  el: (tag: unknown, props?: Record<string, unknown> | null, ...children: unknown[]) => unknown,
  value: string,
  options: Array<{ id: string; name: string }>,
  onChange: (value: string) => void,
): unknown {
  return el('select', {
    className: 'dsd-new-input',
    value,
    onChange: (event: Record<string, unknown>) => onChange(String((event.target as { value?: string } | undefined)?.value ?? '')),
  }, ...options.map(option => el('option', { key: option.id, value: option.id }, option.name)))
}
