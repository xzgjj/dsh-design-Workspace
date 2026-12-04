/**
 * 新建面板的两个可复用小件：范式折叠组与文件选择区。
 *
 * 从 `new-project.ts` 拆出来只为守住单文件行数门禁；两者都只依赖宿主注入的 React，
 * 不读任何仓储状态，工位把当前值传进来、把选择回传出去。
 */

import type { ReactApi, Translate } from './types.js'

/** 三组的两个中性选项：不设限制（沿用引擎默认）与自动导演匹配（dsh-ppt 原稿的 auto 语义）。 */
export const AUTO_NOTE: Record<'blueprint' | 'template' | 'theme', string> = {
  blueprint: '按大纲自动升维版式',
  template: '按场景路由最佳范本',
  theme: '优先继承范本主题',
}

/** 体积文案：只用于让人确认选对了文件。 */
export function sizeOf(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}

/** 拖拽事件里取第一个文件；没有就是 null。 */
function droppedFile(event: Record<string, unknown>): File | null {
  const dom = event as { dataTransfer?: { files?: FileList } }
  return dom.dataTransfer?.files?.[0] ?? null
}

/** 原生选择器里取第一个文件，并清空 value，允许再次选同一个文件。 */
function pickedFile(event: Record<string, unknown>): File | null {
  const target = event.target as { files?: FileList; value?: string } | undefined
  const file = target?.files?.[0] ?? null
  if (target !== undefined) target.value = ''
  return file
}

/**
 * 范式折叠组：标题栏显示当前选择与可选数量，点开才铺全部选项。
 *
 * 第一项「不设限制」、第二项「自动导演匹配」在所有组里都固定存在；
 * 选中任意一项后立即收起 —— 选完还铺着二十个 chip 会挡住下面的字段。
 */
export function createGroupChip(React: ReactApi) {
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
export function createFilePick(React: ReactApi) {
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
    const show = props.file
    const drag = {
      onDragOver: (event: Record<string, unknown>) => {
        ;(event as { preventDefault?: () => void }).preventDefault?.()
        setOver(true)
      },
      onDragLeave: () => setOver(false),
      onDrop: (event: Record<string, unknown>) => {
        const dom = event as { preventDefault?: () => void }
        dom.preventDefault?.()
        setOver(false)
        const file = droppedFile(event)
        if (file !== null) props.onPick(file)
      },
    }
    const body = show === null
      ? el('span', { className: 'dsd-new-drop-hint' }, props.hint)
      : el('span', { className: 'dsd-new-drop-name' }, show.name, el('span', { className: 'dsd-new-drop-size' }, sizeOf(show.size)))
    const picker = el('label', { className: 'dsd-btn dsd-btn-quiet dsd-new-pick' },
      props.t('new.file.pick'),
      el('input', {
        type: 'file',
        accept: props.accept,
        className: 'dsd-new-pick-input',
        onChange: (event: Record<string, unknown>) => {
          const file = pickedFile(event)
          if (file !== null) props.onPick(file)
        },
      }),
    )
    return el('div', { className: 'dsd-new-field' },
      el('span', { className: 'dsd-new-label' }, props.label),
      el('div', { className: 'dsd-new-drop', 'data-over': String(over), 'data-has': String(show !== null) }, body,
        el('div', { className: 'dsd-new-drop-row' }, picker,
          show === null ? null : el('button', { type: 'button', className: 'dsd-new-link', onClick: () => props.onPick(null) }, props.t('new.file.clear')),
        ),
      ),
    )
  }
}
