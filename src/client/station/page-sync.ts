/** 网页工位的页面同步与左侧内联对话装配。 */

import { pageRequestOf } from '../browser/model.js'
import type { InlineApi } from '../conversation/inline-types.js'
import type { StationSnapshot } from './client.js'
import type { StationDeps } from './deps.js'
import type { StationState } from './project-state.js'
import type { useStationBrowser } from './browser-dock.js'
import type { useStationWorkspace } from './workspace.js'

type Browser = ReturnType<typeof useStationBrowser>
type Workspace = ReturnType<typeof useStationWorkspace>

/** 从作品库打开网页工程：不等人点“预览”，直接展开浏览器并加载 page.html。 */
function useAutoOpenPage(deps: StationDeps, projectId: string, state: StationState, browser: Browser, seen: { current: string }): void {
 deps.React.useEffect(() => {
  if (deps.kind !== 'page' || projectId === '' || state.project === null) return undefined
  if (seen.current === projectId) return undefined
  seen.current = projectId
  browser.openPage(pageRequestOf(projectId, state.project.meta.title), { autoOpen: true })
  return undefined
 }, [projectId, state.project?.meta.revision])
}

/** 模型在对话里改完文件后，工位不需要手动刷新：revision 变了就重载当前页。 */
function usePageRevisionPoll(deps: StationDeps, projectId: string, state: StationState, browser: Browser, revisionRef: { current: number }): void {
 deps.React.useEffect(() => {
  if (deps.kind !== 'page' || projectId === '') return undefined
  let alive = true
  const timer = setInterval(() => {
   void deps.client.load(projectId).then(next => {
    if (!alive || next.meta.revision <= revisionRef.current) return
    revisionRef.current = next.meta.revision
    state.setProject(next)
    if (next.payload?.kind === 'page') state.setPayload(next.payload)
    browser.openPage(pageRequestOf(projectId, next.meta.title), { autoOpen: false })
   }).catch(() => undefined)
  }, 1500)
  return () => { alive = false; clearInterval(timer) }
 }, [projectId, deps.kind])
}

/** 网页工程的自动打开与轮询重载。 */
export function useStationPageSync(
 deps: StationDeps,
 projectId: string,
 state: StationState,
 browser: Browser,
 refs: { autoPage: { current: string }; pageRevision: { current: number } },
): void {
 useAutoOpenPage(deps, projectId, state, browser, refs.autoPage)
 usePageRevisionPoll(deps, projectId, state, browser, refs.pageRevision)
}

/** 左侧内联对话：网页工程加载完成后才挂；在等会话 id 时把批注留到 onReady 再发。 */
export function useStationChat(deps: StationDeps, args: {
 Inline: unknown
 chatOpen: boolean
 projectId: string
 project: StationSnapshot | null
 workspace: Workspace
 inlineApiRef: { current: InlineApi | null }
 pendingRef: { current: string }
}): unknown {
 const blocked = args.Inline === null || !args.chatOpen || (deps.kind === 'page' && (args.projectId === '' || args.project === null))
 if (blocked) return null
 return deps.React.createElement('div', { className: 'dsd-station-chat' }, deps.React.createElement(args.Inline as never, {
  session: args.workspace.session,
  onBusy: args.workspace.setChatBusy,
  onReady: (api: InlineApi) => {
   args.inlineApiRef.current = api
   const pending = args.pendingRef.current
   // 会话 id 还没回来时先等下一次 onReady，避免把批注发成一个新会话。
   if (pending !== '' && api.conversationId !== '') {
    args.pendingRef.current = ''
    api.send(pending)
   }
  },
 }))
}
