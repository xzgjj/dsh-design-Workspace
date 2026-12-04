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
import type { DesignPrefs } from './design-prefs.js'
import type { ReactApi, Translate } from './types.js'

export type NewSource = 'blueprint' | 'import' | 'pptx'

/** 设计相关字段：弹窗草稿与提交后的请求共用同一组名字。 */
interface NewProjectDesignFields {
  themeId: string
  blueprintId: string
  templateId: string
  styleId: string
  aspect: string
  words: number
}

export interface NewProjectFields extends NewProjectDesignFields {
  kind: ProjectKind
  source: NewSource
  title: string
  /** 一句话目标（网页/卡片/文字必填，PPT 可并入大纲）。 */
  brief: string
  /** Markdown 大纲或要点。 */
  outline: string
  /** 参考文件路径（拖拽或手填；文件选择器走 `upload`）。 */
  file: string
  /** 文件选择器拿到的文件；提交时按原始字节上传，不依赖本地路径。 */
  upload: File | null
}

export interface NewProjectRequest extends NewProjectDesignFields {
  kind: ProjectKind
  title: string
  source: NewSource
  brief: string
  outline: string[]
  file: string | null
  /** 需要走上传导入的文件；`null` 表示没有选文件。 */
  upload: File | null
}

type StyleList = { themes: Array<{ id: string; name: string }>; blueprints: Array<{ id: string; name: string }>; templates: Array<{ id: string; name: string }>; available: boolean }

const ASPECTS: Record<ProjectKind, string> = { ppt: '16:9', page: '16:9', card: '3:4', text: '16:9' }
const WORDS: Record<ProjectKind, number> = { ppt: 0, page: 0, card: 120, text: 600 }

/** 按 kind 与偏好给出一份合理默认；用户改过的字段不会被这里覆盖（弹窗内保留本地状态）。 */
function defaultFields(kind: ProjectKind, prefs: DesignPrefs): NewProjectFields {
  return {
    kind,
    source: 'blueprint',
    title: '',
    brief: '',
    outline: '',
    themeId: kind === 'ppt' ? prefs.pptTheme : 'default',
    blueprintId: 'none',
    templateId: 'none',
    styleId: prefs.pageStyle,
    aspect: ASPECTS[kind],
    words: WORDS[kind],
    file: '',
    upload: null,
  }
}

/**
 * 解析大纲：优先 `##` 标题，其次 `- ` 列表项；都为空时按空行切段。
 *
 * @param markdown - 用户粘贴的 Markdown / 要点。
 */
function parseOutline(markdown: string): string[] {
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
function buildNewProjectRequest(fields: NewProjectFields): { ok: true; value: NewProjectRequest } | { ok: false; error: string } {
  const title = fields.title.trim()
  if (title === '') return { ok: false, error: '先起一个标题，作品库里才好找' }
  if (fields.kind === 'ppt' && fields.source !== 'blueprint' && fields.upload === null && fields.file.trim() === '') {
    return { ok: false, error: fields.source === 'pptx' ? '先选一个 .pptx 旧稿' : '先选数据表、报告或 PDF（.xlsx/.csv/.tsv/.docx/.pdf）' }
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
      upload: fields.upload,
    },
  }
}

/** 示例：新建弹窗的"填入示例大纲"用，避免用户面对空框发呆。 */
const SAMPLE_OUTLINE = ['## 核心结论句（自动识别指标升级 KPI 卡片）', '- **关键指标**：达成 118%', '', '## 痛点与对策对比', '- 原流程耗时高：上线自动化门禁缩短 50%'].join('\n')

export interface NewProjectDialogDeps {
  React: ReactApi
  t: Translate
  kind: ProjectKind
  prefs: DesignPrefs
  /** 主题/蓝图/范本清单；用 getter 是为了目录异步到位后不用重挂表单。 */
  styles?: StyleList | (() => StyleList | undefined)
  onCreate: (request: NewProjectRequest) => void
  onClose: () => void
  /**
   * 呈现形态：`panel` 是开始页右侧栏里的内联表单（默认），
   * `dialog` 是居中遮罩弹窗。默认取 panel，因为唯一的入口在右栏顶部的「新建」。
   */
  variant?: 'panel' | 'dialog'
}

type El = ReactApi['createElement']

function select(el: El, value: string, options: Array<{ id: string; name: string }>, onChange: (value: string) => void): unknown {
  return el('select', {
    className: 'dsd-new-input',
    value,
    onChange: (event: Record<string, unknown>) => onChange(String((event.target as { value?: string } | undefined)?.value ?? '')),
  }, ...options.map(option => el('option', { key: option.id, value: option.id }, option.name)))
}

function fieldOf(el: El, label: string, control: unknown): unknown {
  return el('label', { className: 'dsd-new-field' }, el('span', { className: 'dsd-new-label' }, label), control)
}

/** 取输入框的当前字符串；事件形状不确定时退化为空串。 */
function valueOf(event: Record<string, unknown>): string {
  return String((event.target as { value?: string } | undefined)?.value ?? '')
}

function inputOf(el: El, value: string, placeholder: string, onChange: (value: string) => void, extra: Record<string, unknown> = {}): unknown {
  return el('input', { className: 'dsd-new-input', value, placeholder, onChange: (event: Record<string, unknown>) => onChange(valueOf(event)), ...extra })
}

function areaOf(el: El, value: string, placeholder: string, rows: number, onChange: (value: string) => void): unknown {
  return el('textarea', {
    className: 'dsd-new-input dsd-new-area',
    rows,
    value,
    placeholder,
    onChange: (event: Record<string, unknown>) => onChange(valueOf(event)),
  })
}

function titleField(el: El, t: Translate, fields: NewProjectFields, isPpt: boolean, patch: (value: Partial<NewProjectFields>) => void): unknown {
  return fieldOf(
    el,
    t(isPpt ? 'new.title.ppt' : 'new.title'),
    inputOf(el, fields.title, isPpt ? '例：2026 Q4 研发效能复盘与规划' : '例：新品落地页', value => patch({ title: value })),
  )
}

/**
 * 范式折叠组：标题栏显示当前选择与可选数量，点开才铺全部选项。
 *
 * 三组（行业场景蓝图 / 标杆范本契约 / 视觉主题）共用同一套折叠展开结构。
 * 第一项固定是「自动导演匹配」，对应 dsh-ppt 原稿的 `auto` 语义：
 * 蓝图不限、范本按场景路由、主题在选范本时优先继承范本。
 *
 * 选中任意一项后立即收起 —— 选完还铺着 20 个 chip 会挡住下面的字段。
 */
function createGroupChip(React: ReactApi) {
  return function GroupChip(props: {
    label: string
    hint: string
    value: string
    options: Array<{ id: string; name: string; note?: string }>
    onChange: (value: string) => void
  }): unknown {
    const el = React.createElement
    const [open, setOpen] = React.useState(false)
    const current = props.options.find(option => option.id === props.value) ?? props.options[0]
    const head = el('summary', { className: 'dsd-new-group-sum' },
      el('span', { className: 'dsd-new-group-label' }, props.label),
      el('span', { className: 'dsd-new-group-value', 'data-auto': String(current?.id === 'none') }, current?.name ?? ''),
      el('span', { className: 'dsd-new-group-count' }, props.hint),
      el('span', { className: 'dsd-new-group-caret', 'aria-hidden': 'true' }, '⌄'),
    )
    const chips = props.options.map(option => el('button', {
      key: option.id,
      type: 'button',
      className: 'dsd-new-chip',
      'data-active': String(option.id === props.value),
      'aria-pressed': String(option.id === props.value),
      title: option.note ?? option.name,
      onClick: () => { setOpen(false); props.onChange(option.id) },
    },
    el('span', { className: 'dsd-new-chip-name' }, option.name),
    option.note === undefined ? null : el('span', { className: 'dsd-new-chip-note' }, option.note),
    ))
    return el('details', {
      className: 'dsd-new-group',
      open,
      onToggle: (event: Record<string, unknown>) => {
        const next = (event.target as { open?: boolean } | undefined)?.open
        if (typeof next === 'boolean' && next !== open) setOpen(next)
      },
    }, head, el('div', { className: 'dsd-new-chips' }, ...chips))
  }
}

/**
 * 文件选择区：拖拽 + 原生选择器。
 *
 * 只给字节，不给路径 —— 浏览器沙箱里拿不到绝对路径，上传由服务端落临时文件。
 */
function createFilePick(React: ReactApi) {
  return function FilePick(props: {
    label: string
    hint: string
    accept: string
    file: File | null
    onPick: (file: File | null) => void
    t: Translate
  }): unknown {
    const el = React.createElement
    const [over, setOver] = React.useState(false)
    const take = (list: FileList | null | undefined): void => {
      const picked = list?.[0]
      if (picked !== undefined) props.onPick(picked)
    }
    return el('div', { className: 'dsd-new-field' },
      el('span', { className: 'dsd-new-label' }, props.label),
      el('div', {
        className: 'dsd-new-drop',
        'data-over': String(over),
        'data-has': String(props.file !== null),
        onDragOver: (event: Record<string, unknown>) => {
          (event as { preventDefault?: () => void }).preventDefault?.()
          setOver(true)
        },
        onDragLeave: () => setOver(false),
        onDrop: (event: Record<string, unknown>) => {
          const dom = event as { preventDefault?: () => void; dataTransfer?: { files?: FileList } }
          dom.preventDefault?.()
          setOver(false)
          take(dom.dataTransfer?.files)
        },
      },
      props.file === null
        ? el('span', { className: 'dsd-new-drop-hint' }, props.hint)
        : el('span', { className: 'dsd-new-drop-name' }, props.file.name, el('span', { className: 'dsd-new-drop-size' }, sizeOf(props.file.size))),
      el('div', { className: 'dsd-new-drop-row' },
        el('label', { className: 'dsd-btn dsd-btn-quiet dsd-new-pick' },
          props.t('new.file.pick'),
          el('input', {
            type: 'file',
            accept: props.accept,
            className: 'dsd-new-pick-input',
            onChange: (event: Record<string, unknown>) => {
              const target = event.target as { files?: FileList; value?: string } | undefined
              take(target?.files)
              if (target !== undefined) target.value = ''
            },
          }),
        ),
        props.file === null
          ? null
          : el('button', {
              type: 'button',
              className: 'dsd-new-link',
              onClick: () => props.onPick(null),
            }, props.t('new.file.clear')),
      ),
      ),
    )
  }
}

/** 体积文案：只用于让人确认选对了文件。 */
function sizeOf(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}

/** 三组的两个中性选项：不设限制（沿用引擎默认）与自动导演匹配（dsh-ppt 原稿的 auto 语义）。 */
const AUTO_NOTE: Record<'blueprint' | 'template' | 'theme', string> = {
  blueprint: '按大纲自动升维版式',
  template: '按场景路由最佳范本',
  theme: '优先继承范本主题',
}

/** PPT 三个范式组（场景蓝图 / 范本契约 / 视觉主题）→ 大纲或文件，按来源只显示相关的。 */
function pptFieldsOf(
  el: El,
  React: ReactApi,
  t: Translate,
  fields: NewProjectFields,
  patch: (value: Partial<NewProjectFields>) => void,
  styles: StyleList | undefined,
): unknown[] {
  const Group = createGroupChip(React)
  const FilePick = createFilePick(React)
  // 每组两枚中性选项：不设限制（不落 op，用引擎默认）与自动导演匹配（落 auto，由引擎决定）。
  const auto = (kind: 'blueprint' | 'template' | 'theme'): Array<{ id: string; name: string; note?: string }> => [
    { id: 'none', name: t('new.none'), note: t('new.none.note') },
    { id: 'auto', name: t('new.auto'), note: AUTO_NOTE[kind] },
  ]
  const blueprints = [...auto('blueprint'), ...(styles?.templates ?? []).map(item => ({ id: item.id, name: item.name }))]
  const templates = [...auto('template'), ...(styles?.blueprints ?? []).map(item => ({ id: item.id, name: item.name }))]
  const themes = [...auto('theme'), ...(styles?.themes ?? []).map(item => ({ id: item.id, name: item.name }))]
  const group = (key: string, label: string, count: number, value: string, options: Array<{ id: string; name: string; note?: string }>, onChange: (id: string) => void): unknown =>
    React.createElement(Group, { key, label, hint: `${String(count)} 套可选`, value, options, onChange })
  const style: unknown[] = [
    group('blueprint', t('new.blueprint'), blueprints.length - 2, fields.blueprintId, blueprints, value => patch({ blueprintId: value })),
    group('template', t('new.template'), templates.length - 2, fields.templateId, templates, value => patch({ templateId: value })),
    group('theme', t('new.theme'), themes.length - 2, fields.themeId, themes, value => patch({ themeId: value })),
  ]
  if (fields.source !== 'blueprint') {
    const isPptx = fields.source === 'pptx'
    return [
      React.createElement(FilePick, {
        key: 'file',
        label: isPptx ? t('new.file.pptx') : t('new.file'),
        hint: isPptx ? t('new.file.pptx.hint') : t('new.file.hint'),
        accept: isPptx ? '.pptx' : '.xlsx,.csv,.tsv,.docx,.pdf',
        file: fields.upload,
        t,
        onPick: (file: File | null) => patch({ upload: file, ...(file === null ? {} : { title: fields.title.trim() === '' ? file.name.replace(/\.[^.]+$/u, '') : fields.title }) }),
      }),
      ...style,
    ]
  }
  return [
    ...style,
    el('label', { className: 'dsd-new-field', key: 'outline' },
      el('span', { className: 'dsd-new-label' }, t('new.outline')),
      areaOf(el, fields.outline, '## 分页标题\n- 要点', 6, value => patch({ outline: value })),
      el('button', { type: 'button', className: 'dsd-new-link', onClick: () => patch({ outline: SAMPLE_OUTLINE }) }, t('new.outline.sample')),
    ),
  ]
}

/** 工位三字段：brief、风格 + 画幅/字数、参考素材。 */
function stationFieldsOf(el: El, t: Translate, fields: NewProjectFields, patch: (value: Partial<NewProjectFields>) => void): unknown[] {
  const isText = fields.kind === 'text'
  const measure = isText
    ? el('input', {
        className: 'dsd-new-input',
        type: 'number',
        value: String(fields.words),
        onChange: (event: Record<string, unknown>) => patch({ words: Number(valueOf(event)) }),
      })
    : select(el, fields.aspect, [{ id: '16:9', name: '16:9' }, { id: '4:5', name: '4:5' }, { id: '1:1', name: '1:1' }, { id: '3:4', name: '3:4' }], value => patch({ aspect: value }))
  return [
    fieldOf(el, t('new.brief'), areaOf(el, fields.brief, t('new.brief.placeholder'), 3, value => patch({ brief: value }))),
    el('div', { className: 'dsd-new-row', key: 'style' },
      fieldOf(el, t('new.style'), select(el, fields.styleId, PAGE_STYLES.map(style => ({ id: style.id, name: style.label })), value => patch({ styleId: value }))),
      fieldOf(el, isText ? t('new.words') : t('new.aspect'), measure),
    ),
    fieldOf(el, t('new.ref'), inputOf(el, fields.file, t('new.ref.placeholder'), value => patch({ file: value }))),
  ]
}

/**
 * 来源分段控件：三选一常显，切换只改 `source`，不重排页面高度。
 *
 * 用既有 `new.tab.*` 文案，不新增 key；`role=group` + `aria-pressed` 让读屏能听到当前选中。
 */
function sourcesOf(el: El, t: Translate, fields: NewProjectFields, patch: (value: Partial<NewProjectFields>) => void): unknown {
  const item = (id: NewSource, label: string): unknown => el('button', {
    key: id,
    type: 'button',
    className: 'dsd-new-seg-btn',
    'data-active': String(fields.source === id),
    'aria-pressed': String(fields.source === id),
    onClick: () => patch({ source: id }),
  }, label)
  return el('div', { className: 'dsd-new-seg', role: 'group' },
    item('blueprint', t('new.tab.blueprint')),
    item('import', t('new.tab.import')),
    item('pptx', t('new.tab.pptx')),
  )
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
    const el = React.createElement

    const submit = (): void => {
      const checked = buildNewProjectRequest(fields)
      if (checked.ok !== true) {
        setError(checked.error)
        return
      }
      deps.onCreate(checked.value)
    }

    const styles = typeof deps.styles === 'function' ? deps.styles() : deps.styles
    const body = isPpt ? pptFieldsOf(el, React, t, fields, patch, styles) : stationFieldsOf(el, t, fields, patch)
    const panel = deps.variant === 'dialog' ? false : true
    const card = el('div', { className: 'dsd-new-card', 'data-glass': 'true', 'data-variant': panel ? 'panel' : 'dialog' },
      el('header', { className: 'dsd-new-head' },
        panel ? null : el('h2', { id: 'dsd-new-title' }, t(isPpt ? 'new.head.ppt' : 'new.head.station')),
        el('button', {
          type: 'button',
          className: 'dsd-icon-btn',
          onClick: deps.onClose,
          'aria-label': t('new.close'),
        }, '×'),
      ),
      // 来源说明只在右栏头部出现一次（那里常显），卡片里不再重复一遍。
      isPpt ? null : el('p', { className: 'dsd-new-hint' }, t('new.hint.station')),
      isPpt ? sourcesOf(el, t, fields, patch) : null,
      el('div', { className: 'dsd-new-body' }, titleField(el, t, fields, isPpt, patch), ...body),
      error === '' ? null : el('p', { className: 'dsd-error', role: 'alert' }, error),
      el('footer', { className: 'dsd-new-foot' },
        el('button', { type: 'button', className: 'dsd-btn dsd-btn-primary dsd-new-cta', onClick: submit }, t(isPpt ? 'new.submit.ppt' : 'new.submit')),
        el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: deps.onClose }, t('new.cancel')),
      ),
    )
    return panel
      ? el('section', { className: 'dsd-new-panel', 'aria-label': t(isPpt ? 'new.head.ppt' : 'new.head.station') }, card)
      : el('div', { className: 'dsd-new-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dsd-new-title' }, card)
  }
}
