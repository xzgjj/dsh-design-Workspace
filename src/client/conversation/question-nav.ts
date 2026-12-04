/**
 * 对话内提问导航（P25）。
 *
 * 与 DeepSeek Harness 的消息定位一致：**不切会话**，只在当前对话里按用户提问
 * 跳转。左侧常驻三个小圆点（上一个 / 当前 / 下一个），悬停只显示原生 title，
 * 不弹气泡、不占正文宽度；点击后把对应提问滚到视口顶部附近。
 *
 * 只读 DOM 位置，不持有消息数据：消息仍由对话状态机渲染，导航失联时静默消失。
 */

import type { TurnView } from '../../shared/chat-view.js'
import type { ReactApi, Translate } from '../types.js'
import { scrollNodeOf, type ScrollNode } from './scroll.js'

/** 提问导航依赖。 */
export interface QuestionNavDeps {
  React: ReactApi
  t: Translate
  turns: TurnView[]
  /** 当前对话的消息流节点；真正的滚动容器由 `scrollNodeOf` 向上解析。 */
  scrollRef: { current: unknown }
  /** `inline` 贴住工位页面滚动容器；`slot` 作为首页 flex 行的一列。 */
  layout: 'inline' | 'slot'
}

/** 只保留有文字的用户提问，顺序与渲染顺序一致。 */
export function questionOf(turns: TurnView[]): Array<{ id: string; text: string }> {
  return turns
    .filter(turn => turn.role === 'user' && turn.text.trim() !== '')
    .map(turn => ({ id: turn.id, text: turn.text.trim() }))
}

/** 当前视口顶部对应的提问下标；没有命中时取第一个。 */
export function activeQuestionAt(tops: number[], scrollTop: number, probe = 18): number {
  let active = 0
  for (let index = 0; index < tops.length; index += 1) {
    if ((tops[index] ?? 0) <= scrollTop + probe) active = index
    else break
  }
  return active
}

/** 把导航挂到父级；hooks 留在组件内部。 */
export function questionNavElement(deps: QuestionNavDeps): unknown {
  if (questionOf(deps.turns).length <= 1) return null
  return deps.React.createElement(renderQuestionNav as never, deps as unknown as Record<string, unknown>)
}

type ScrollHost = ScrollNode & {
  querySelectorAll?: (selector: string) => ArrayLike<{ getBoundingClientRect(): { top: number } }>
  getBoundingClientRect?: () => { top: number }
}

/** 量一次每个提问相对滚动容器的偏移；量不到就清空，导航静默消失。 */
function measureTops(deps: QuestionNavDeps, refs: {
 nodesRef: { current: number[] }
 containerRef: { current: ScrollNode | null }
 setActive: (index: number) => void
}): void {
 const thread = deps.scrollRef.current as ScrollHost | null
 const container = scrollNodeOf(thread) as ScrollHost | null
 if (thread === null || container === null || thread.querySelectorAll === undefined) {
  refs.nodesRef.current = []
  return
 }
 refs.containerRef.current = container
 const nodes = Array.from(thread.querySelectorAll('.dsdc-turn[data-role="user"]'))
 const base = container.getBoundingClientRect?.().top ?? 0
 refs.nodesRef.current = nodes.map(node => node.getBoundingClientRect().top - base + container.scrollTop)
 if (refs.nodesRef.current.length > 0) refs.setActive(activeQuestionAt(refs.nodesRef.current, container.scrollTop))
}

/** 滚动时按帧节流量一次；没有 rAF 的环境直接量。 */
function useScrollWatch(deps: QuestionNavDeps, measure: () => void): void {
 deps.React.useEffect(() => {
  const container = scrollNodeOf(deps.scrollRef.current)
  if (container?.addEventListener === undefined) return undefined
  let frame = 0
  const onScroll = (): void => {
   if (frame !== 0) return
   if (typeof requestAnimationFrame !== 'function') {
    measure()
    return
   }
   frame = requestAnimationFrame(() => {
    frame = 0
    measure()
   })
  }
  container.addEventListener('scroll', onScroll)
  return () => {
   container.removeEventListener?.('scroll', onScroll)
   if (frame !== 0 && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame)
  }
 }, [deps.scrollRef, deps.turns.length])
}

/** 单个圆点：上一个 / 当前 / 下一个，越界置灰。 */
function dotNode(deps: QuestionNavDeps, args: {
 offset: number
 index: number
 question: { text: string } | undefined
 jump: (index: number) => void
}): unknown {
 const { offset, index, question, jump } = args
 const disabled = question === undefined
 return deps.React.createElement('button', {
  key: offset,
  type: 'button',
  className: 'dsdc-qnav-dot',
  'data-active': String(offset === 0),
  'data-side': offset === -1 ? 'prev' : offset === 1 ? 'next' : 'current',
  disabled,
  title: question === undefined ? undefined : question.text.slice(0, 120),
  'aria-label': question === undefined ? deps.t('chat.qnav.empty') : `${index + 1}. ${question.text.slice(0, 60)}`,
  onClick: () => { if (!disabled) jump(index) },
 })
}

function renderQuestionNav(deps: QuestionNavDeps): unknown {
 const React = deps.React
 const questions = questionOf(deps.turns)
 const [active, setActive] = React.useState(0)
 const nodesRef = React.useRef<number[]>([])
 const containerRef = React.useRef<ScrollNode | null>(null)

 const measure = (): void => measureTops(deps, { nodesRef, containerRef, setActive })

 React.useEffect(() => {
  measure()
 }, [deps.turns.length, deps.scrollRef])

 useScrollWatch(deps, measure)

 const jump = (index: number): void => {
  const top = nodesRef.current[index]
  const container = containerRef.current
  if (top === undefined || container === null) return
  setActive(index)
  const target = Math.max(0, top - 12)
  if (container.scrollTo !== undefined) container.scrollTo({ top: target, behavior: 'smooth' })
  else container.scrollTop = target
 }

 return React.createElement(
  'div',
  {
   className: `dsdc-qnav dsdc-qnav--${deps.layout}`,
   role: 'navigation',
   'aria-label': deps.t('chat.qnav.title'),
   onMouseEnter: measure,
  },
  ...[-1, 0, 1].map(offset => {
   const index = active + offset
   return dotNode(deps, { offset, index, question: questions[index], jump })
  }),
 )
}
