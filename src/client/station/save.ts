/** 工位保存：手动保存、卡片自动保存、文字「存为作品」。 */

import { runBusy } from '../task.js'
import type { Setter } from '../types.js'
import type { StationDeps } from './deps.js'
import { persistStation, type StationState } from './project-state.js'

const AUTOSAVE_MS = 600

export function useStationSave(deps: StationDeps, projectId: string, state: StationState) {
 const [busy, setBusy] = deps.React.useState<boolean>(false)
 const savingRef = deps.React.useRef<boolean>(false)
 const { project, setProject, payload, notice, setNotice, fail, lastSavedRef } = state

 const save = async (): Promise<void> => {
  if (projectId === '' || project === null) {
   setNotice('文字工位先点「存为作品」才会创建工程')
   return
  }
  if (savingRef.current) return
  savingRef.current = true
  await runBusy(setBusy, fail, () => persistStation(deps, projectId, project, payload, { setProject, setNotice, lastSavedRef }))
  savingRef.current = false
 }

 return { busy, save, setBusy, notice }
}

/** 自动保存：card 载荷变化后写盘；网页由模型工具直接写文件，文字默认不建工程。 */
export function useStationAutosave(deps: StationDeps, state: StationState, save: () => Promise<void>): void {
 const { project, payload, lastSavedRef } = state
 deps.React.useEffect(() => {
  if (deps.kind === 'page' || deps.kind === 'text' || project === null) return undefined
  if (JSON.stringify(payload) === lastSavedRef.current) return undefined
  const timer = setTimeout(() => void save(), AUTOSAVE_MS)
  return () => clearTimeout(timer)
 }, [payload, project?.meta.revision])
}

/** 文字工位落盘：标题取正文首个非空行，创建后选中新工程。 */
export function useSaveAsWork(deps: StationDeps, state: StationState, busy: boolean, setBusy: Setter<boolean>) {
 const { payload, setNotice, fail } = state

 const saveAsWork = async (): Promise<void> => {
  if (deps.kind !== 'text' || payload.kind !== 'text') return
  const title = payload.text.source.split('\n').find((line: string) => line.trim() !== '')?.slice(0, 40) ?? '未命名文字'
  await runBusy(setBusy, fail, async () => {
   const created = await deps.client.create('text', title, payload)
   deps.store.setSelectedProject(created.meta.id)
   setNotice('已存为作品')
  })
 }

 return { busy, saveAsWork }
}
