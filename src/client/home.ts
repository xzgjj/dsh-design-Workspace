/**
 * 首页：只有对话一个内容。
 *
 * 大标题 + 输入器 + 四个快捷提示，占满首屏；不放作品卡、不放工位卡——
 * 作品与工位都在左侧导航里，首页保持"一句话开始"的单焦点。
 */

import type { PanelStore } from './store.js'
import type { Translate } from './types.js'
import type { ReactApi } from './types.js'
import { resolveHomeState, type HomeState } from './view-state.js'

export interface HomeDeps {
 React: ReactApi
 t: Translate
 store: PanelStore
}

const QUICK = [
 { key: 'home.quick.ppt', text: '做一份季度复盘 PPT' },
 { key: 'home.quick.page', text: '做一个产品发布落地页' },
 { key: 'home.quick.card', text: '做三张 3:4 上新卡片' },
 { key: 'home.quick.text', text: '把这段介绍去掉 AI 味' },
]

function el(deps: HomeDeps, tag: string, props?: Record<string, unknown> | null, ...children: unknown[]): unknown {
 return deps.React.createElement(tag, props ?? null, ...children)
}

function renderNotice(deps: HomeDeps, state: HomeState): unknown {
 if (state !== 'no-model') return null
 const action = el(deps, 'button', { className: 'dsd-link', type: 'button', disabled: true, title: '设置页还没开放' }, deps.t('home.noModel.action'))
 return el(deps, 'div', { className: 'dsd-notice' }, el(deps, 'span', { className: 'dsd-dot' }), deps.t('home.noModel.banner'), action)
}

function renderTools(deps: HomeDeps, state: HomeState): unknown {
 const attach = el(deps, 'button', { className: 'dsd-tool', type: 'button', disabled: true, title: deps.t('stage.badge') }, `＋ ${deps.t('home.composer.attach')}`)
 const skill = el(deps, 'button', { className: 'dsd-tool', type: 'button', disabled: true, title: deps.t('stage.badge') }, `/ ${deps.t('home.composer.skill')}`)
 const mode = el(deps, 'span', { className: 'dsd-mode' }, deps.t('home.composer.mode'))
 const send = el(
  deps,
  'button',
  { className: 'dsd-send', type: 'button', 'data-on': String(state === 'ready'), disabled: true, title: deps.t('stage.badge') },
  deps.t('home.composer.send'),
 )
 return el(deps, 'div', { className: 'dsd-composer-foot' }, attach, skill, mode, send)
}

function renderComposer(deps: HomeDeps, state: HomeState): unknown {
 const input = el(deps, 'textarea', {
  className: 'dsd-input',
  rows: 3,
  placeholder: deps.t('home.composer.placeholder'),
  value: deps.store.get().draft,
  'aria-label': deps.t('home.composer.placeholder'),
  onChange: (event: unknown) => deps.store.setDraft((event as { target: { value: string } }).target.value),
 })
 return el(deps, 'div', { className: 'dsd-composer', 'data-ready': String(state === 'ready') }, input, renderTools(deps, state))
}

function renderQuick(deps: HomeDeps): unknown {
 const chips = QUICK.map(item =>
  el(deps, 'button', { key: item.key, className: 'dsd-prompt', type: 'button', onClick: () => deps.store.setDraft(item.text) }, deps.t(item.key)),
 )
 return el(deps, 'div', { className: 'dsd-prompts' }, ...chips)
}

/**
 * 创建首页组件。
 *
 * @param deps - React、翻译与状态仓。
 */
export function createHome(deps: HomeDeps): unknown {
 return function Home(): unknown {
  const snapshot = deps.store.get()
  const state = resolveHomeState({ online: snapshot.online, status: snapshot.status })
  if (state === 'offline') return el(deps, 'div', { className: 'dsd-home' })
  const kicker = el(deps, 'p', { className: 'dsd-kicker' }, deps.t('home.kicker'))
  const heading = el(deps, 'h1', { className: 'dsd-home-title' }, deps.t('home.hero.title'))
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
   renderComposer(deps, state),
   renderQuick(deps),
   pending,
   keys,
  )
  return el(deps, 'div', { className: 'dsd-home', 'data-state': state }, el(deps, 'div', { className: 'dsd-home-aura', 'aria-hidden': true }), inner)
 }
}


