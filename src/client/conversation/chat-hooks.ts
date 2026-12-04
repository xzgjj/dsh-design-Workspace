/**
 * 对话侧共用的钩子（P31-C）。
 *
 * 首页壳与工位内联壳原先各写一份"拉技能目录 / 轮询子代理 / 贴底滚动 /
 * 整页拖放 / 光标回填 / 附件导入"，两处的取消与去抖细节还不完全一样。
 * 这里只收拢形状最稳定的一组：每个钩子都自管生命周期，调用方给 key 与回调即可，
 * 不再各自记 `alive`。
 */

import type { ReactApi } from '../types.js'
import type { SubagentList } from './subagents.js'
import type { SkillCatalogView, SkillRow } from './skills.js'
import type { InlineApi } from './inline-types.js'
import { readFileAsBase64 } from './files.js'
import { bottomOf, isNearBottom } from './scroll.js'
import { usePicker } from './picker.js'
import { replaceToken, type TokenHit } from './composer-token.js'
import { restoreCaret } from './composer.js'

/**
 * 内联对话就绪时交接发送面。
 *
 * 开始页与三工位都靠这条桥接批注：会话 id 还没回来时先别发，
 * 否则批注会落成一条新会话；下一次 `onReady` 再补。
 */
export function makeReadyBridge(
  inlineApiRef: { current: InlineApi | null },
  pendingRef: { current: string },
): (api: InlineApi) => void {
  return (api: InlineApi): void => {
    inlineApiRef.current = api
    const pending = pendingRef.current
    if (pending === '' || api.conversationId === '') return
    pendingRef.current = ''
    api.send(pending)
  }
}

/** 贴底滚动句柄：`toBottom(true)` 强制落底，`false` 只在用户仍贴底时跟随。 */
export interface StickBottom {
  scrollRef: { current: HTMLElement | null }
  /** 用户是否仍在底部附近；调用方可直接改它（例如发送后强制恢复跟随）。 */
  stickRef: { current: boolean }
  toBottom: (force: boolean) => void
  /** 直接挂到滚动容器的 `onScroll`。 */
  onScroll: (event: unknown) => void
}

/** 两处贴底共用的时序：切会话强制落底，来新内容时按贴底状态跟随。 */
export function useStickEffects(
  React: ReactApi,
  stick: { stickRef: { current: boolean }; toBottom: (force: boolean) => void },
  keys: { resetKey: string; followKey: string },
): void {
  React.useEffect(() => {
    stick.stickRef.current = true
    stick.toBottom(true)
  }, [keys.resetKey])

  React.useEffect(() => {
    if (!stick.stickRef.current) return
    stick.toBottom(false)
  }, [keys.followKey])
}

/**
 * 贴底滚动：首帧滚到底，之后只在用户还贴着底部时跟随新内容。
 *
 * @param options - `resetKey` 变（切会话）时强制落底；`followKey` 变（来新内容）时按贴底状态跟随；
 *   `selector` 是内容节点，用于尺寸变化补滚。
 */
export function useStickToBottom(
  React: ReactApi,
  options: { resetKey: string; followKey: string; selector: string },
): StickBottom {
  const scrollRef = React.useRef<HTMLElement | null>(null)
  const stickRef = React.useRef(true)

  /** 落到底部：首帧先滚，下一帧再补一次，避免历史/输入卡撑高后停在半途。 */
  const toBottom = (force: boolean): void => {
    const node = scrollRef.current
    if (node === null || node === undefined) return
    const settle = (): void => {
      if (force || stickRef.current) node.scrollTop = bottomOf(node.scrollHeight)
    }
    settle()
    if (typeof requestAnimationFrame !== 'function') return
    requestAnimationFrame(() => requestAnimationFrame(settle))
  }

  useStickEffects(React, { stickRef, toBottom }, options)

  // Markdown/字体晚一帧撑高时 scrollHeight 还会变；贴底状态下用尺寸观察补滚。
  React.useEffect(() => {
    const node = scrollRef.current
    const content = node?.querySelector(options.selector) ?? null
    if (node === null || node === undefined || content === null || typeof ResizeObserver !== 'function') return undefined
    const observer = new ResizeObserver(() => {
      if (stickRef.current) node.scrollTop = bottomOf(node.scrollHeight)
    })
    observer.observe(content)
    return () => observer.disconnect()
  }, [options.resetKey, options.selector])

  const onScroll = (event: unknown): void => {
    const node = (event as { currentTarget: { scrollTop: number; scrollHeight: number; clientHeight: number } }).currentTarget
    stickRef.current = isNearBottom(node.scrollTop, node.scrollHeight, node.clientHeight)
  }

  return { scrollRef, stickRef, toBottom, onScroll }
}

/**
 * `/` 菜单展开时拉一次技能目录。
 *
 * 每次展开都拉：安装/更新技能后无需重启；失败只影响菜单，下次展开重试。
 */
export function useSkillCatalog(
  React: ReactApi,
  options: {
    open: boolean
    load?: (conversationId?: string) => Promise<SkillCatalogView>
    conversationId: string
    setRows: (rows: SkillRow[]) => void
  },
): void {
  React.useEffect(() => {
    if (!options.open || options.load === undefined) return undefined
    let alive = true
    void options.load(options.conversationId).then(catalog => {
      if (alive) options.setRows(catalog.rows)
    }).catch(() => {
      // 目录失败只影响菜单：保留空列表，下次展开重试，输入本身不受影响。
      if (alive) options.setRows([])
    })
    return () => {
      alive = false
    }
  }, [options.open, options.conversationId, options.load])
}

/**
 * 统计页的子代理轮询：切走立即停，卸载后不再写状态。
 *
 * @returns 最近一次拿到的列表；未启用或尚未返回时为 `null`。
 */
export function useSubagentView(
  React: ReactApi,
  options: { enabled: boolean; load?: (conversationId: string) => Promise<SubagentList>; conversationId: string },
): SubagentList | null {
  const [view, setView] = React.useState<SubagentList | null>(null)
  React.useEffect(() => {
    const load = options.load
    if (!options.enabled || load === undefined) return undefined
    let alive = true
    const tick = (): void => {
      if (!alive) return
      void load(options.conversationId).then(next => {
        if (alive) setView(next)
      })
    }
    tick()
    const timer = setInterval(tick, 2000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [options.enabled, options.load, options.conversationId])
  return view
}

/**
 * 整页拖放：只处理带 Files 的拖拽，用进出计数避免子元素抖动。
 *
 * @returns 是否有文件正悬在窗口上（用于画高亮层）。
 */
export function useWindowDropZone(
  React: ReactApi,
  options: { enabled: boolean; onFiles: (files: FileList) => void },
): boolean {
  const [active, setActive] = React.useState(false)
  React.useEffect(() => {
    const win = globalThis.window
    if (!options.enabled || typeof win?.addEventListener !== 'function') return undefined
    let depth = 0
    const hasFiles = (event: DragEvent): boolean => Array.isArray(event.dataTransfer?.types)
      && event.dataTransfer.types.includes('Files')
    const onEnter = (event: DragEvent): void => {
      if (!hasFiles(event)) return
      depth += 1
      setActive(true)
    }
    const onOver = (event: DragEvent): void => {
      if (hasFiles(event)) event.preventDefault()
    }
    const onLeave = (): void => {
      depth = Math.max(0, depth - 1)
      if (depth === 0) setActive(false)
    }
    const onDrop = (event: DragEvent): void => {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth = 0
      setActive(false)
      const files = event.dataTransfer?.files
      if (files !== undefined && files !== null) options.onFiles(files)
    }
    win.addEventListener('dragenter', onEnter)
    win.addEventListener('dragover', onOver)
    win.addEventListener('dragleave', onLeave)
    win.addEventListener('drop', onDrop)
    return () => {
      win.removeEventListener('dragenter', onEnter)
      win.removeEventListener('dragover', onOver)
      win.removeEventListener('dragleave', onLeave)
      win.removeEventListener('drop', onDrop)
    }
  }, [options.enabled, options.onFiles])
  return active
}

/** 草稿写回后把光标放回输入框；只在插入发生时执行一次。 */
export function useCaretRestore(
  React: ReactApi,
  options: { inputRef: { current: unknown }; caretRef: { current: number | null }; draft: string; restore: (ref: { current: unknown }, caret: number) => void },
): void {
  React.useEffect(() => {
    if (options.caretRef.current === null) return
    const caret = options.caretRef.current
    options.caretRef.current = null
    options.restore(options.inputRef, caret)
  }, [options.draft])
}

/** 输入器公共骨架：`/` 候选、光标回填与技能目录。两套壳只保留各自的落盘与拖放差异。 */
export interface ComposerCore {
  skillRows: SkillRow[]
  boxRef: { current: unknown }
  inputRef: { current: unknown }
  picker: ReturnType<typeof usePicker>
}

/**
 * 装配输入器骨架。
 *
 * @param deps - 文件导入通道与技能目录加载器（都可缺省）。
 * @param args - 当前草稿、草稿写回与所处会话；插入候选后由此回填光标。
 */
export function useComposerCore(
  React: ReactApi,
  deps: { files?: Parameters<typeof usePicker>[1]['files']; skills?: (conversationId?: string) => Promise<SkillCatalogView> },
  args: { draft: string; writeDraft: (text: string) => void; conversationId: string },
): ComposerCore {
  const [skillRows, setSkillRows] = React.useState<SkillRow[]>([])
  const boxRef = React.useRef<unknown>(null)
  const inputRef = React.useRef<unknown>(null)
  const caretRef = React.useRef<number | null>(null)
  const picker = usePicker(React, {
    ...(deps.files === undefined ? {} : { files: deps.files }),
    skills: skillRows,
    boxRef,
    onInsert: (insert: string, token: TokenHit) => {
      const next = replaceToken(args.draft, token, insert)
      caretRef.current = next.caret
      args.writeDraft(next.text)
    },
  })
  useCaretRestore(React, { inputRef, caretRef, draft: args.draft, restore: restoreCaret })
  useSkillCatalog(React, {
    open: picker.view?.kind === 'slash',
    ...(deps.skills === undefined ? {} : { load: deps.skills }),
    conversationId: args.conversationId,
    setRows: setSkillRows,
  })
  return { skillRows, boxRef, inputRef, picker }
}

/** 附件导入的成功/失败回调；文案与错误码由调用方决定，这里不猜。 */
export interface AttachmentImporterDeps {
  files?: { importFile(name: string, base64: string): Promise<{ path: string; name: string; bytes: number }> }
  /** 超限等"不发请求"的拒绝；返回 `false` 即跳过该文件。 */
  accept: (file: File) => boolean
  onRejected: (file: File) => void
  onAdded: (saved: { path: string; name: string; bytes: number }) => void
  onError: (message: string) => void
}

/**
 * 把拖进来的文件读成附件。
 *
 * 单个文件失败只记一条错误，后面的文件继续；超限直接跳过——
 * 整批中断会丢掉本来能用的文件。
 */
export function makeAttachmentImporter(deps: AttachmentImporterDeps): (files: FileList | File[]) => Promise<void> {
  return async (files: FileList | File[]): Promise<void> => {
    const client = deps.files
    if (client === undefined) return
    for (const file of Array.from(files)) {
      if (!deps.accept(file)) {
        deps.onRejected(file)
        continue
      }
      try {
        const base64 = await readFileAsBase64(file)
        deps.onAdded(await client.importFile(file.name, base64))
      } catch (error) {
        deps.onError(error instanceof Error ? error.message : String(error))
      }
    }
  }
}
