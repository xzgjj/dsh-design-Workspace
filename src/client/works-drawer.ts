/**
 * 作品库抽屉（S2）：工位开始页的「打开」不再是跳页，而是在原地选。
 *
 * 复用既有 `/projects` 列表（store.works），不新开接口；点一条就把工程 id 交给
 * 当前工位，跨类型时顺手切页 —— 用户不必记住作品属于哪个工位。
 */

import { screenState } from './states.js'
import type { PanelStore } from './store.js'
import type { ReactApi, Translate } from './types.js'

const KIND_PAGE: Record<string, string> = { ppt: 'ppt', page: 'page', card: 'card', text: 'text' }

export interface WorksDrawerDeps {
  React: ReactApi
  t: Translate
  store: PanelStore
}

/**
 * 创建抽屉组件。
 *
 * @param deps - React、翻译与状态仓。
 */
export function createWorksDrawer(deps: WorksDrawerDeps) {
  return function WorksDrawer(): unknown {
    const { React, t, store } = deps
    const snapshot = store.get()
    if (!snapshot.worksOpen) return null
    const el = React.createElement
    const close = (): void => store.setWorksOpen(false)
    const state = screenState({ loading: snapshot.worksLoading, hasData: snapshot.works.length > 0, error: null })
    const items = snapshot.works.slice(0, 12)
    return el('div', { className: 'dsd-drawer', role: 'dialog', 'aria-modal': 'true' },
      el('div', { className: 'dsd-drawer-card' },
        el('header', { className: 'dsd-drawer-head' },
          el('h2', null, t('drawer.open.title')),
          el('button', { type: 'button', className: 'dsd-icon-btn', onClick: close, 'aria-label': t('settings.close') }, '×'),
        ),
        state === 'loading'
          ? el('p', { className: 'dsd-set2-note' }, t('state.loading.title'))
          : state === 'empty'
            ? el('div', { className: 'dsd-drawer-empty' },
                el('p', null, t('drawer.open.empty')),
                el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: close }, t('drawer.open.new')),
              )
            : el('ul', { className: 'dsd-drawer-list' }, ...items.map(work => el('li', { key: work.id },
                el('button', {
                  type: 'button',
                  className: 'dsd-drawer-item',
                  onClick: () => {
                    store.setSelectedProject(work.id)
                    const page = KIND_PAGE[work.kind] ?? 'ppt'
                    store.setPage(page as never)
                    store.setWorksOpen(false)
                  },
                },
                el('span', { className: 'dsd-drawer-kind', 'data-kind': work.kind }, t(`kind.${work.kind}`)),
                el('span', { className: 'dsd-drawer-title' }, work.title),
                el('time', { className: 'dsd-drawer-time' }, new Date(work.updatedAt).toLocaleDateString()),
                ),
              ))),
      ),
    )
  }
}
