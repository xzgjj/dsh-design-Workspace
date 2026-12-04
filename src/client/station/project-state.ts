/** 工位工程状态：载入、重载与保存后回填 revision。 */

import type { StationPayload } from '../../shared/contract.js'
import { emptyPayload } from '../../shared/station-payload.js'
import type { Setter } from '../types.js'
import { describeError } from '../http.js'
import type { StationSnapshot } from './client.js'
import type { StationDeps } from './deps.js'

/** 载入已有工程；载荷类型不一致时只保留工程正文，不覆盖空载荷。 */
function useStationLoad(deps: StationDeps, projectId: string, handlers: {
 setProject: Setter<StationSnapshot | null>
 setPayload: Setter<StationPayload>
 setSelected: Setter<string>
 lastSavedRef: { current: string }
 setNotice: Setter<string>
}): void {
 deps.React.useEffect(() => {
  if (projectId === '') return undefined
  let alive = true
  void deps.client.load(projectId).then(next => {
   if (!alive) return
   handlers.setProject(next)
   if (next.payload === undefined || next.payload.kind !== deps.kind) return
   handlers.setPayload(next.payload)
   handlers.lastSavedRef.current = JSON.stringify(next.payload)
   if (next.payload.kind === 'page' && next.payload.web.pages[0] !== undefined) handlers.setSelected(next.payload.web.pages[0].id)
  }).catch((error: unknown) => { if (alive) handlers.setNotice(describeError(error)) })
  return () => { alive = false }
 }, [projectId])
}

export function useStationProject(deps: StationDeps, projectId: string) {
 const [project, setProject] = deps.React.useState<StationSnapshot | null>(null)
 const [payload, setPayload] = deps.React.useState<StationPayload>(emptyPayload(deps.kind, '未命名作品'))
 const [selected, setSelected] = deps.React.useState<string>('p1')
 const [notice, setNotice] = deps.React.useState<string>('')
 const lastSavedRef = deps.React.useRef<string>('')

 const fail = (error: unknown): void => setNotice(describeError(error))

 const reload = async (): Promise<void> => {
  if (projectId === '') return
  const next = await deps.client.load(projectId)
  setProject(next)
  if (next.payload !== undefined && next.payload.kind === deps.kind) {
   setPayload(next.payload)
   lastSavedRef.current = JSON.stringify(next.payload)
  }
 }

 useStationLoad(deps, projectId, { setProject, setPayload, setSelected, lastSavedRef, setNotice })

 return { project, setProject, payload, setPayload, selected, setSelected, notice, setNotice, fail, lastSavedRef, reload }
}

/** 工位状态钩子的返回面；生成闭环单独成文件后仍需同一份类型。 */
export type StationState = ReturnType<typeof useStationProject>

/** 保存一次并回填服务端 revision。 */
export async function persistStation(deps: StationDeps, projectId: string, project: StationSnapshot, payload: StationPayload, callbacks: {
 setProject: Setter<StationSnapshot | null>
 setNotice: Setter<string>
 lastSavedRef: { current: string }
}): Promise<void> {
 const result = await deps.client.save(projectId, project.meta.revision, payload)
 callbacks.lastSavedRef.current = JSON.stringify(payload)
 callbacks.setProject({ ...project, meta: { ...project.meta, revision: result.revision } })
 callbacks.setNotice(`已保存 · R${result.revision}`)
}
