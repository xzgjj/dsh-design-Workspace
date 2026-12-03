/**
 * 输入触发候选：`@` 引用与 `/` 命令共用的状态机 + 列表渲染。
 *
 * 首页与工位都挂这一个 hook，规则只有一份：
 * - 文本/光标变化时 `sync`；token 消失就关；
 * - Esc / 点输入器外部 / 失焦 / 选中 / 发送 都会 `close`；
 * - ↑↓ 移动、Enter/Tab 选中；目录项进入下一层，文件项写回 `@path`。
 *
 * 不依赖浏览器全局也能跑单测：没有 `document` 时跳过外部点击监听。
 */

import type { TokenHit, TokenEntry } from './composer-token.js'
import { filterEntries, findToken, quoteMention } from './composer-token.js'
import type { DirEntryView, FilesClient } from './files.js'
import type { SkillRow } from './skills.js'
import type { ReactApi } from '../types.js'

/** `/` 内置命令：只放设计域动作；技能项全部来自 `/skills`，不在这里硬编码。 */
export const SLASH_ITEMS: ReadonlyArray<{ label: string; hint: string; insert: string }> = [
  { label: '文件', hint: '插入 @ 引用', insert: '@' },
  { label: '目标', hint: '补充目标', insert: '目标：' },
  { label: '计划', hint: '先出计划不落盘', insert: '先给计划，不要落盘：' },
]

/** 列表项：`insert` 是选中后写入输入框的文本。 */
export interface PickerItem {
  id: string
  label: string
  hint: string
  kind: 'up' | 'dir' | 'file' | 'insert'
  path: string
  insert: string
  /** 落点置顶项：排在普通技能前，并带「置顶」标记。 */
  pinned?: boolean
}

/** 菜单里描述最多保留的字符；超出单行省略。 */
export const SKILL_HINT_LIMIT = 48

/**
 * 描述压成单行短句。
 *
 * 菜单是列表不是正文：长描述会把名字挤没（P21 的真实故障），这里先截断，
 * 完整描述在技能自己的文档里。
 */
export function clipHint(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length <= SKILL_HINT_LIMIT ? flat : `${flat.slice(0, SKILL_HINT_LIMIT)}…`
}

/** 选择器状态；`token` 随光标一起更新。 */
export interface PickerView {
  kind: TokenHit['kind']
  token: TokenHit
  root: string
  entries: DirEntryView[]
  loading: boolean
  active: number
}

/** 选择器对外操作。 */
export interface PickerApi {
  view: PickerView | null
  /** 文本或光标变化后调用；token 不在就自动收起。 */
  sync(text: string, caret: number): void
  /** 键盘处理；返回 true 表示已消费。IME 组合中的 Enter 必须留给输入法。 */
  onKey(event: { key?: string; shiftKey?: boolean; isComposing?: boolean; nativeEvent?: { isComposing?: boolean }; preventDefault?: () => void }): boolean
  /** 选中第 index 项；目录项进入下一层并保持展开。 */
  pickIndex(index: number): boolean
  move(delta: number): void
  close(): void
}

/** 把目录条目投影成列表项。 */
function entryItems(view: PickerView, entries: TokenEntry[]): PickerItem[] {
  const up: PickerItem[] = view.root === '' ? [] : [{ id: 'up', label: '上一级', hint: view.root, kind: 'up', path: '', insert: '' }]
  const rows = entries.map(entry => ({
    id: entry.path,
    label: entry.isDirectory ? `📁 ${entry.name}` : entry.name,
    hint: entry.isDirectory ? '进入目录' : '引用这个文件',
    kind: entry.isDirectory ? 'dir' as const : 'file' as const,
    path: entry.path,
    insert: entry.isDirectory ? '' : `${quoteMention(entry.path)} `,
  }))
  return [...up, ...rows]
}

/**
 * 当前视图的全部候选（已过滤）。
 *
 * @param view - 选择器状态。
 * @param skills - `/` 菜单里的技能清单。
 */
export function itemsOf(view: PickerView | null, skills: SkillRow[] = []): PickerItem[] {
  if (view === null) return []
  if (view.kind === 'slash') {
    const builtins: PickerItem[] = SLASH_ITEMS.map(item => ({
      id: `cmd-${item.label}`,
      label: `/${item.label}`,
      hint: item.hint,
      kind: 'insert',
      path: '',
      insert: item.insert,
    }))
    // 置顶项紧跟内置命令，其余保持宿主顺序；过滤不会打乱这个次序。
    const pinned = skills.filter(skill => skill.pinned === true)
    const rest = skills.filter(skill => skill.pinned !== true)
    const skillItems: PickerItem[] = [...pinned, ...rest].map(skill => ({
      id: `skill-${skill.name}`,
      label: `/${skill.name}`,
      hint: clipHint(skill.description ?? (skill.label === skill.name ? '' : skill.label)),
      kind: 'insert',
      path: '',
      insert: `/${skill.name} `,
      ...(skill.pinned === true ? { pinned: true } : {}),
    }))
    const needle = view.token.query.trim().toLowerCase()
    return [...builtins, ...skillItems].filter(item =>
      needle === '' ||
      item.label.toLowerCase().replace(/^\//, '').startsWith(needle) ||
      item.hint.toLowerCase().includes(needle))
  }
  const alone = view.entries
  return entryItems(view, filterEntries(alone, view.token.query, 12))
}

/**
 * 建一个选择器。
 *
 * @param React - 宿主注入的 React。
 * @param opts - 文件客户端、技能清单、写回回调、输入器根节点。
 */
export function usePicker(React: ReactApi, opts: {
  files?: FilesClient
  skills: SkillRow[]
  onInsert: (insert: string, token: TokenHit) => void
  boxRef: { current: unknown }
}): PickerApi {
  const [view, setView] = React.useState<PickerView | null>(null)
  const rootRef = React.useRef('')
  const seqRef = React.useRef(0)
  /** Esc 关闭后，紧接着的 keyup/click 不应把同一个 token 重新打开。 */
  const suppressedRef = React.useRef(false)
  const skillsRef = React.useRef<SkillRow[]>(opts.skills)
  skillsRef.current = opts.skills
  const insertRef = React.useRef(opts.onInsert)
  insertRef.current = opts.onInsert
  const filesRef = React.useRef<FilesClient | undefined>(opts.files)
  filesRef.current = opts.files

  const loadRoot = async (root: string): Promise<{ root: string; entries: DirEntryView[] } | null> => {
    const files = filesRef.current
    if (files === undefined) return null
    const list = await files.list(root).catch(() => null)
    return list === null ? null : { root: list.dir, entries: list.entries }
  }

  const ensureRoot = async (): Promise<{ root: string; entries: DirEntryView[] } | null> => {
    const files = filesRef.current
    if (files === undefined) return null
    if (rootRef.current !== '') return loadRoot(rootRef.current)
    const roots = await files.drives().catch(() => [])
    const first = roots[0]
    if (first === undefined) return { root: '', entries: [] }
    rootRef.current = first.path
    return loadRoot(first.path)
  }

  const sync = (text: string, caret: number): void => {
    if (suppressedRef.current) {
      suppressedRef.current = false
      return
    }
    const token = findToken(text, caret)
    if (token === null) {
      setView(null)
      return
    }
    if (token.kind === 'slash') {
      setView(previous => {
        if (previous !== null && previous.kind === 'slash' && previous.token.start === token.start) return { ...previous, token }
        return { kind: 'slash', token, root: '', entries: [], loading: false, active: 0 }
      })
      return
    }
    setView(previous => {
      if (previous !== null && previous.kind === 'mention' && previous.token.start === token.start && previous.root !== '') {
        return { ...previous, token }
      }
      return { kind: 'mention', token, root: rootRef.current, entries: [], loading: true, active: 0 }
    })
    const seq = seqRef.current + 1
    seqRef.current = seq
    void ensureRoot().then(target => {
      if (seqRef.current !== seq || target === null) return
      setView(previous => previous === null || previous.token.start !== token.start
        ? previous
        : { ...previous, root: target.root, entries: target.entries, loading: false })
    }).catch(() => {
      if (seqRef.current !== seq) return
      setView(previous => (previous === null ? null : { ...previous, loading: false }))
    })
  }

  const enter = (path: string): void => {
    rootRef.current = path
    const seq = seqRef.current + 1
    seqRef.current = seq
    setView(previous => (previous === null ? null : { ...previous, root: path, entries: [], loading: true, active: 0 }))
    void loadRoot(path).then(target => {
      if (seqRef.current !== seq || target === null) return
      rootRef.current = target.root
      setView(previous => (previous === null ? null : { ...previous, root: target.root, entries: target.entries, loading: false }))
    }).catch(() => {
      if (seqRef.current === seq) setView(previous => (previous === null ? null : { ...previous, loading: false }))
    })
  }

  const pickIndex = (index: number): boolean => {
    if (view === null) return false
    const items = itemsOf(view, skillsRef.current)
    const item = items[index] ?? items[view.active] ?? items[0]
    if (item === undefined) return false
    if (item.kind === 'dir') {
      enter(item.path)
      return true
    }
    if (item.kind === 'up') {
      const parent = view.root.replace(/[\\/][^\\/]*$/, '')
      if (parent !== '' && parent !== view.root) enter(parent)
      else setView(null)
      return true
    }
    insertRef.current(item.insert, view.token)
    setView(null)
    return true
  }

  const move = (delta: number): void => {
    if (view === null) return
    const count = itemsOf(view, skillsRef.current).length
    if (count === 0) return
    setView(previous => previous === null ? null : { ...previous, active: (previous.active + delta + count) % count })
  }

  const onKey = (event: { key?: string; shiftKey?: boolean; isComposing?: boolean; nativeEvent?: { isComposing?: boolean }; preventDefault?: () => void }): boolean => {
    const composing = event.isComposing === true || event.nativeEvent?.isComposing === true
    if (view === null || composing) return false
    const key = event.key ?? ''
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault?.()
      move(key === 'ArrowDown' ? 1 : -1)
      return true
    }
    if (key === 'Escape') {
      event.preventDefault?.()
      suppressedRef.current = true
      setView(null)
      return true
    }
    if ((key === 'Enter' || key === 'Tab') && event.shiftKey !== true) {
      // 没有候选时不要吞键：Enter 仍要能提交/结束输入法组合，Tab 仍要能切焦点。
      if (itemsOf(view, skillsRef.current).length === 0) return false
      event.preventDefault?.()
      return pickIndex(view.active)
    }
    return false
  }

  React.useEffect(() => {
    const doc = globalThis.document
    if (doc === undefined) return
    const box = opts.boxRef.current as { contains?: (node: unknown) => boolean } | null
    const onDown = (event: { target?: unknown }): void => {
      const target = (event as { target?: unknown }).target
      if (box !== null && typeof box?.contains === 'function' && box.contains(target)) return
      setView(null)
    }
    doc.addEventListener('pointerdown', onDown as EventListener, true)
    return () => doc.removeEventListener('pointerdown', onDown as EventListener, true)
  }, [])

  return { view, sync, onKey, pickIndex, move, close: () => setView(null) }
}

/**
 * 渲染候选列表：`role=listbox` + `aria-activedescendant`。
 *
 * @param deps - React 与翻译。
 * @param view - 选择器状态。
 * @param skills - `/` 菜单技能。
 * @param handlers - 选中/悬停。
 */
export function renderPicker(
  deps: { React: ReactApi; t: (key: string, params?: Record<string, string | number>) => string },
  view: PickerView | null,
  skills: SkillRow[],
  handlers: { pick: (index: number) => void; hover: (index: number) => void },
): unknown {
  const React = deps.React
  if (view === null) return null
  const items = itemsOf(view, skills)
  const active = Math.min(view.active, Math.max(items.length - 1, 0))
  const empty = view.loading ? deps.t('chat.picker.loading') : deps.t('chat.picker.empty')
  return React.createElement(
    'div',
    {
      className: 'dsdc-picker',
      role: 'listbox',
      'aria-label': view.kind === 'mention' ? deps.t('chat.picker.mention') : deps.t('chat.picker.slash'),
      'aria-activedescendant': items.length === 0 ? undefined : `dsdc-pick-${active}`,
    },
    view.kind === 'mention'
      ? React.createElement('div', { className: 'dsdc-picker-head' }, view.root === '' ? deps.t('chat.picker.root.none') : view.root)
      : null,
    items.length === 0
      ? React.createElement('p', { className: 'dsdc-picker-empty' }, empty)
      : React.createElement(
          'div',
          { className: 'dsdc-picker-list' },
          ...items.map((item, index) => React.createElement(
            'button',
            {
              key: item.id,
              id: `dsdc-pick-${index}`,
              type: 'button',
              role: 'option',
              'aria-selected': String(index === active),
              className: 'dsdc-picker-item',
              'data-active': String(index === active),
              'data-pinned': String(item.pinned === true),
              onPointerDown: (event: { preventDefault?: () => void }) => event.preventDefault?.(),
              onPointerEnter: () => handlers.hover(index),
              onClick: () => handlers.pick(index),
            },
            React.createElement('span', { className: 'dsdc-picker-name' }, item.label),
            item.pinned === true
              ? React.createElement('span', { className: 'dsdc-picker-pin' }, deps.t('chat.skill.pinned'))
              : null,
            item.hint === '' ? null : React.createElement('span', { className: 'dsdc-picker-hint', title: item.hint }, item.hint),
          )),
        ),
  )
}
