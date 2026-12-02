/**
 * 首页：欢迎态与对话态共用同一个组件。
 *
 * 欢迎态只允许一次垂直居中；第一句发出后立刻切到"消息贴顶 + 底部输入器"，
 * 之后无论消息多少都不再居中（`SPEC-P2` C1–C3）。
 * 轨迹 / 统计是首页的顶部子页签，占满内容区且没有输入器。
 */

import type { ActivityItem, ChatTurn, TurnStats } from '../shared/chat-contract.js'
import type { ChatClient } from './chat/controller.js'
import type { ChatState } from './chat/state.js'
import type { PanelStore } from './store.js'
import type { Translate } from './types.js'
import type { ReactApi } from './types.js'
import { resolveHomeState, type HomeState } from './view-state.js'

export interface HomeDeps {
 React: ReactApi
 t: Translate
 store: PanelStore
 chat: ChatClient
}

const QUICK = [
 { key: 'home.quick.ppt', text: '做一份季度复盘 PPT' },
 { key: 'home.quick.page', text: '做一个产品发布落地页' },
 { key: 'home.quick.card', text: '做三张 3:4 上新卡片' },
 { key: 'home.quick.text', text: '把这段介绍去掉 AI 味' },
]

const ACTIVITY_LABEL: Record<ActivityItem['kind'], string> = {
 context: '上下文',
 thinking: '思考',
 tool: '工具',
 status: '状态',
}

function el(deps: HomeDeps, tag: string, props?: Record<string, unknown> | null, ...children: unknown[]): unknown {
 return deps.React.createElement(tag, props ?? null, ...children)
}

function renderNotice(deps: HomeDeps, state: HomeState): unknown {
 if (state !== 'no-model') return null
 const action = el(deps, 'button', { className: 'dsd-link', type: 'button', onClick: () => deps.store.setSettings(true) }, deps.t('home.noModel.action'))
 return el(deps, 'div', { className: 'dsd-notice' }, el(deps, 'span', { className: 'dsd-dot' }), deps.t('home.noModel.banner'), action)
}

function renderSkillMenu(deps: HomeDeps, chat: ChatState): unknown {
 if (!chat.skillMenuOpen) return null
 const items = chat.skills.length === 0
  ? [el(deps, 'p', { className: 'dsd-menu-empty' }, deps.t('home.skill.empty'))]
  : chat.skills.map(skill => el(
     deps,
     'button',
     {
      key: skill.name,
      className: 'dsd-menu-item',
      type: 'button',
      onClick: () => {
       deps.chat.setDraft(`/${skill.name} ${chat.draft.replace(/^\s*\/[\w.-]+\s*/, '')}`)
       deps.chat.toggleSkillMenu(false)
      },
     },
     el(deps, 'span', { className: 'dsd-menu-name' }, `/${skill.name}`),
     el(deps, 'span', { className: 'dsd-menu-note' }, skill.label),
    ))
 return el(deps, 'div', { className: 'dsd-menu', role: 'menu' }, ...items)
}

function renderTools(deps: HomeDeps, state: HomeState, chat: ChatState): unknown {
 const ready = state === 'ready' && !chat.streaming
 const attach = el(deps, 'button', {
  className: 'dsd-tool',
  type: 'button',
  onClick: () => (globalThis.document?.getElementById('dsd-file') as HTMLInputElement | null)?.click(),
  disabled: chat.streaming,
 }, `＋ ${deps.t('home.composer.attach')}`)
 const skill = el(deps, 'button', {
  className: 'dsd-tool',
  type: 'button',
  'data-on': String(chat.skillMenuOpen),
  onClick: () => deps.chat.toggleSkillMenu(),
  disabled: chat.streaming,
 }, `/ ${deps.t('home.composer.skill')}`)
 const mode = el(deps, 'span', { className: 'dsd-mode' }, deps.t('home.composer.mode'))
 const send = chat.streaming
  ? el(deps, 'button', { className: 'dsd-send', type: 'button', 'data-on': 'true', onClick: () => deps.chat.stop() }, deps.t('home.composer.stop'))
  : el(deps, 'button', {
     className: 'dsd-send',
     type: 'button',
     'data-on': String(ready && chat.draft.trim() !== ''),
     disabled: !ready || chat.draft.trim() === '',
     onClick: () => void deps.chat.send(),
    }, deps.t('home.composer.send'))
 return el(deps, 'div', { className: 'dsd-composer-foot' }, attach, skill, mode, send)
}

function renderComposer(deps: HomeDeps, state: HomeState, chat: ChatState): unknown {
 const input = el(deps, 'textarea', {
  className: 'dsd-input',
  rows: 3,
  placeholder: deps.t('home.composer.placeholder'),
  value: chat.draft,
  'aria-label': deps.t('home.composer.placeholder'),
  onChange: (event: unknown) => deps.chat.setDraft((event as { target: { value: string } }).target.value),
  onKeyDown: (event: unknown) => {
   const key = event as { key: string; shiftKey?: boolean; preventDefault?(): void }
   if (key.key === 'Enter' && key.shiftKey !== true) {
    key.preventDefault?.()
    void deps.chat.send()
   }
  },
  onDrop: (event: unknown) => {
   const drop = event as { preventDefault?(): void; dataTransfer?: { files?: ArrayLike<File> } }
   drop.preventDefault?.()
   if (drop.dataTransfer?.files !== undefined) void deps.chat.importFiles(drop.dataTransfer.files)
  },
 })
 const file = el(deps, 'input', {
  id: 'dsd-file',
  type: 'file',
  multiple: true,
  className: 'dsd-file-input',
  onChange: (event: unknown) => {
   const files = (event as { target: { files?: ArrayLike<File> } }).target.files
   if (files !== undefined) void deps.chat.importFiles(files)
  },
 })
 return el(deps, 'div', { className: 'dsd-composer', 'data-ready': String(state === 'ready') }, file, renderSkillMenu(deps, chat), input, renderTools(deps, state, chat))
}

function renderQuick(deps: HomeDeps, chat: ChatState): unknown {
 const chips = QUICK.map(item =>
  el(deps, 'button', { key: item.key, className: 'dsd-prompt', type: 'button', onClick: () => deps.chat.setDraft(item.text) }, deps.t(item.key)),
 )
 return el(deps, 'div', { className: 'dsd-prompts' }, ...chips)
}

function renderActivity(deps: HomeDeps, items: ActivityItem[], streaming: boolean): unknown {
 if (items.length === 0) return null
 const summary = streaming
  ? deps.t('chat.activity.running', { count: items.length })
  : deps.t('chat.activity.done', { count: items.length, tools: items.filter(item => item.kind === 'tool').length })
 const rows = items.map(item => el(
  deps,
  'div',
  { key: item.id, className: 'dsd-act', 'data-kind': item.kind, 'data-status': item.status },
  el(deps, 'span', { className: 'dsd-act-kind' }, ACTIVITY_LABEL[item.kind]),
  el(deps, 'span', { className: 'dsd-act-label' }, item.label),
  item.detail === undefined ? null : el(deps, 'span', { className: 'dsd-act-detail' }, item.detail),
 ))
 return el(deps, 'details', { className: 'dsd-activity', open: streaming ? true : undefined }, el(deps, 'summary', null, summary), el(deps, 'div', { className: 'dsd-act-list' }, ...rows))
}

function renderPlan(deps: HomeDeps, chat: ChatState): unknown {
 if (chat.plan === null) return null
 const plan = chat.plan
 const outline = plan.outline.map((line, index) => el(deps, 'li', { key: `${index}-${line}` }, line))
 const commit = el(deps, 'button', {
  className: 'dsd-cta',
  type: 'button',
  disabled: chat.streaming,
  onClick: () => void deps.chat.commitPlan(),
 }, deps.t('chat.plan.commit'))
 return el(
  deps,
  'div',
  { className: 'dsd-plan' },
  el(deps, 'div', { className: 'dsd-plan-head' }, el(deps, 'span', { className: 'dsd-plan-kicker' }, deps.t(`chat.plan.kind.${plan.kind}`)), el(deps, 'h3', null, plan.title)),
  el(deps, 'ol', { className: 'dsd-plan-outline' }, ...outline),
  el(deps, 'div', { className: 'dsd-plan-foot' }, el(deps, 'span', { className: 'dsd-plan-note' }, deps.t('chat.plan.note')), commit),
 )
}

function renderMessages(deps: HomeDeps, chat: ChatState): unknown {
 const rows = chat.messages.map(message => {
  const paragraphs = message.text.split(/\n{2,}/).map((part, index) => el(deps, 'p', { key: index }, part))
  return el(deps, 'div', { key: message.id, className: 'dsd-msg', 'data-role': message.role }, ...paragraphs)
 })
 if (chat.live !== '') {
  rows.push(el(deps, 'div', { key: 'live', className: 'dsd-msg', 'data-role': 'assistant', 'data-live': 'true' }, ...chat.live.split(/\n{2,}/).map((part, index) => el(deps, 'p', { key: index }, part))))
 }
 if (chat.streaming) rows.push(el(deps, 'div', { key: 'typing', className: 'dsd-msg dsd-typing', 'data-role': 'assistant' }, deps.t('chat.thinking')))
 return el(deps, 'div', { className: 'dsd-msgs' }, ...rows)
}

function fmt(value: number | null, suffix = ''): string {
 return value === null ? '—' : `${value}${suffix}`
}

function renderStats(deps: HomeDeps, chat: ChatState): unknown {
 const usage = chat.turns.reduce(
  (sum, turn) => ({ steps: sum.steps + turn.stats.steps, tokens: sum.tokens + (turn.stats.tokensOut ?? 0) }),
  { steps: 0, tokens: 0 },
 )
 const latest: TurnStats | null = chat.stats
 const rows = [
  [deps.t('chat.stats.turns'), String(chat.turns.length)],
  [deps.t('chat.stats.steps'), String(usage.steps)],
  [deps.t('chat.stats.tokens'), fmt(latest?.tokensOut ?? null)],
  [deps.t('chat.stats.speed'), fmt(latest?.tokensPerSec ?? null, ' tok/s')],
  [deps.t('chat.stats.cache'), fmt(latest?.cacheHitPercent ?? null, '%')],
  [deps.t('chat.stats.context'), fmt(latest?.contextPercent ?? null, '%')],
 ]
 const grid = rows.map(([label, value]) => el(deps, 'div', { key: label, className: 'dsd-stat' }, el(deps, 'span', { className: 'dsd-stat-label' }, label), el(deps, 'strong', null, value)))
 return el(
  deps,
  'div',
  { className: 'dsd-chat-panel' },
  el(deps, 'div', { className: 'dsd-stat-grid' }, ...grid),
  el(deps, 'h3', { className: 'dsd-sub-head' }, deps.t('chat.stats.subagents')),
  el(deps, 'p', { className: 'dsd-muted' }, deps.t('chat.stats.noSubagents')),
 )
}

function renderTrajectory(deps: HomeDeps, chat: ChatState): unknown {
 if (chat.turns.length === 0) return el(deps, 'p', { className: 'dsd-muted dsd-chat-panel' }, deps.t('chat.trace.empty'))
 const cards = chat.turns.map((turn: ChatTurn) => {
  const header = el(deps, 'div', { className: 'dsd-turn-head' }, el(deps, 'span', null, turn.prompt.slice(0, 60)), el(deps, 'span', { className: 'dsd-mono' }, `${turn.stats.durationMs} ms · ${turn.stats.steps} 步`))
  const rows = turn.activity.map(item => el(
   deps,
   'div',
   { key: item.id, className: 'dsd-trail-row', 'data-kind': item.kind },
   el(deps, 'span', { className: 'dsd-trail-kind' }, ACTIVITY_LABEL[item.kind]),
   el(deps, 'span', { className: 'dsd-trail-label' }, item.label),
   item.detail === undefined ? null : el(deps, 'span', { className: 'dsd-trail-detail' }, item.detail),
  ))
  return el(deps, 'section', { key: turn.id, className: 'dsd-turn' }, header, ...rows)
 })
 return el(deps, 'div', { className: 'dsd-chat-panel' }, ...cards)
}

function statText(value: number | null | undefined, suffix: string, label = ''): string {
 if (value === null || value === undefined) return `${label}—`
 return `${label}${value}${suffix}`
}

function renderStatsLine(deps: HomeDeps, chat: ChatState): unknown {
 if (chat.turns.length === 0) return null
 const latest = chat.stats
 const steps = chat.turns.reduce((sum, turn) => sum + turn.stats.steps, 0)
 const parts = [
  `${chat.turns.length} 轮`,
  `${steps} 步`,
  statText(latest?.tokensPerSec, ' tok/s'),
  statText(latest?.tokensOut, ' tok'),
  statText(latest?.cacheHitPercent, '%', '缓存 '),
  statText(latest?.contextPercent, '%'),
 ]
 return el(deps, 'p', { className: 'dsd-chat-stats' }, parts.join(' · '))
}

function renderConversation(deps: HomeDeps, chat: ChatState, state: HomeState): unknown {
 if (chat.view === 'trace') return el(deps, 'div', { className: 'dsd-chat-body' }, renderTrajectory(deps, chat))
 if (chat.view === 'stats') return el(deps, 'div', { className: 'dsd-chat-body' }, renderStats(deps, chat))
 const stream = el(deps, 'div', { className: 'dsd-stream' }, renderActivity(deps, chat.activity, chat.streaming), renderMessages(deps, chat), renderPlan(deps, chat), chat.notice === null ? null : el(deps, 'p', { className: 'dsd-canceled' }, chat.notice))
 const error = chat.error === null ? null : el(
  deps,
  'div',
  { className: 'dsd-error', 'data-code': chat.error.code },
  el(deps, 'span', null, chat.error.message),
  el(deps, 'button', { className: 'dsd-link', type: 'button', onClick: () => deps.store.setSettings(true) }, deps.t('chat.error.hint')),
 )
 return el(deps, 'div', { className: 'dsd-chat-body' }, stream, renderComposer(deps, state, chat), renderStatsLine(deps, chat), error)
}

/**
 * 创建首页组件。
 *
 * @param deps - React、翻译、状态仓与对话控制器。
 */
export function createHome(deps: HomeDeps): unknown {
 return function Home(): unknown {
  const snapshot = deps.store.get()
  const state = resolveHomeState({ online: snapshot.online, status: snapshot.status })
  const chat = snapshot.chat
  if (state === 'offline') return el(deps, 'div', { className: 'dsd-home' })
  if (chat.started) return el(deps, 'div', { className: 'dsd-chat', 'data-view': chat.view }, renderConversation(deps, chat, state))
  const kicker = el(deps, 'p', { className: 'dsd-kicker' }, deps.t('home.kicker'))
  const heading = el(deps, 'h1', { className: 'dsd-home-title', 'data-dsd-heading': '', tabIndex: -1 }, deps.t('home.hero.title'))
  const sub = el(deps, 'p', { className: 'dsd-home-sub' }, deps.t('home.hero.subtitle'))
  const pending = el(deps, 'p', { className: 'dsd-home-pending' }, deps.t('home.pending'))
  const keys = el(deps, 'p', { className: 'dsd-keys' }, deps.t('home.composer.keys'))
  const inner = el(
   deps,
   'div',
   { className: 'dsd-home-inner' },
   kicker,
   heading,
   sub,
   renderNotice(deps, state),
   renderComposer(deps, state, chat),
   renderQuick(deps, chat),
   pending,
   keys,
  )
  return el(deps, 'div', { className: 'dsd-home', 'data-state': state }, inner)
 }
}
