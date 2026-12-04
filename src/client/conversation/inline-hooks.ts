/**
 * 工位内联对话的自有钩子（P31-C3）。
 *
 * 技能目录、光标回填、附件导入等与首页共用的部分在 `chat-hooks.ts`；
 * 这里只放"内联"独有的两件事：提问轮询，以及"滚动条在消息流祖先上"的贴底跟随。
 */

import type { PendingQuestionView } from '../../shared/chat-view.js'
import type { QuestionsClient, QuestionAnswer } from './questions.js'
import type { InlineChatDeps } from './inline-types.js'
import { bottomOf, isNearBottom, scrollNodeOf } from './scroll.js'

/** 主动提问：拉取而不是第二条 SSE，轮询成本低且可重连。 */
export function useQuestionsPoll(
  deps: InlineChatDeps,
  conversationId: string,
): {
  questions: PendingQuestionView[]
  error: string
  answer: (batch: PendingQuestionView, answers: QuestionAnswer[], cancelled?: boolean) => void
} {
  const React = deps.React
  const [questions, setQuestions] = React.useState<PendingQuestionView[]>([])
  const [error, setError] = React.useState('')
  React.useEffect(() => {
    setQuestions([])
    setError('')
    const client: QuestionsClient | undefined = deps.questions
    if (client === undefined || conversationId === '') return undefined
    let alive = true
    const read = (): void => {
      void client.pending(conversationId).then(list => {
        if (!alive) return
        setQuestions(list)
        if (list.length > 0) setError('')
      }).catch(() => {
        // 提问通道暂时不可用不打断对话；下一次轮询继续尝试。
      })
    }
    read()
    const timer = setInterval(read, 1_200)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [deps.questions, conversationId])

  const answer = (batch: PendingQuestionView, answers: QuestionAnswer[], cancelled?: boolean): void => {
    if (deps.questions === undefined) return
    void deps.questions.respond(batch.conversationId, batch.rpcId, answers, cancelled).then(accepted => {
      if (!accepted) {
        setError(deps.t('chat.question.rejected'))
        return
      }
      setQuestions(previous => previous.filter(item => item.rpcId !== batch.rpcId))
    }).catch(reason => {
      setError(reason instanceof Error ? reason.message : String(reason))
    })
  }

  return { questions, error, answer }
}

/** 内联贴底：真正的滚动条在消息流祖先上，必须沿祖先找，不能只看 thread 自己。 */
export function useInlineStick(
  deps: InlineChatDeps,
  options: { resetKey: string; followKey: string },
): {
  threadRef: { current: unknown }
  stickRef: { current: boolean }
  toBottom: (force: boolean) => void
} {
  const React = deps.React
  const threadRef = React.useRef<unknown>(null)
  /** 是否仍跟随底部：初始为 true，打开历史会话时先落到底部。 */
  const stickRef = React.useRef(true)

  /** 连补两帧：历史撑高时一次滚动常停在半途。 */
  const toBottom = (force: boolean): void => {
    const settle = (): void => {
      const node = scrollNodeOf(threadRef.current)
      if (node !== null && (force || stickRef.current)) node.scrollTop = bottomOf(node.scrollHeight)
    }
    settle()
    if (typeof requestAnimationFrame !== 'function') return
    requestAnimationFrame(() => requestAnimationFrame(settle))
  }

  React.useEffect(() => {
    stickRef.current = true
    toBottom(true)
  }, [options.resetKey])

  React.useEffect(() => {
    if (!stickRef.current) return
    toBottom(false)
  }, [options.followKey])

  // 滚动条可能在祖先上（工位页面整体滚动），不能只听 .dsdc-thread。
  React.useEffect(() => {
    const node = scrollNodeOf(threadRef.current)
    if (node?.addEventListener === undefined) return undefined
    const onScroll = (): void => {
      stickRef.current = isNearBottom(node.scrollTop, node.scrollHeight, node.clientHeight)
    }
    node.addEventListener('scroll', onScroll)
    return () => {
      node.removeEventListener?.('scroll', onScroll)
    }
  }, [options.resetKey, options.followKey])

  // Markdown/图片晚一帧撑高消息流时，scrollHeight 还会变；贴底状态下补滚。
  React.useEffect(() => {
    const thread = threadRef.current as Element | null
    if (thread === null || typeof ResizeObserver !== 'function') return undefined
    const observer = new ResizeObserver(() => {
      if (!stickRef.current) return
      const node = scrollNodeOf(threadRef.current)
      if (node !== null) node.scrollTop = bottomOf(node.scrollHeight)
    })
    observer.observe(thread)
    return () => observer.disconnect()
  }, [options.resetKey, options.followKey])

  return { threadRef, stickRef, toBottom }
}
