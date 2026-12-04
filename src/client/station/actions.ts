/** 工位动作：网页检查与导出（含导出对话框）。 */

import { runBusy } from '../task.js'
import { createExportDialog, exportItemsOf } from '../conversation/export-dialog.js'
import type { StationDeps } from './deps.js'
import type { StationState } from './project-state.js'

function checkMessage(report: { ok: boolean; issues: Array<{ level: string; message: string }> }): string {
 if (report.ok) return '检查通过'
 return report.issues.filter(item => item.level === 'error').map(item => item.message).join('；')
}

/** 网页检查：失败只提示，不阻断编辑。 */
export function useStationCheck(deps: StationDeps, projectId: string, state: StationState) {
 const [busy, setBusy] = deps.React.useState<boolean>(false)
 const runCheck = async (): Promise<void> => {
  if (projectId === '') return
  await runBusy(setBusy, state.fail, async () => state.setNotice(checkMessage(await deps.client.check(projectId))))
 }
 return { checkBusy: busy, runCheck }
}

/** 导出：先选地点再保存导出，降级项一并提示。 */
export function useStationExport(deps: StationDeps, projectId: string, state: StationState, save: () => Promise<void>, Dialog: unknown) {
 const [busy, setBusy] = deps.React.useState<boolean>(false)
 const [dialogOpen, setDialogOpen] = deps.React.useState<boolean>(false)
 // 点「导出」只开对话框；确认后才保存并落盘。
 const runExport = (): void => {
  if (projectId === '') return
  setDialogOpen(true)
 }
 const confirmExport = async (dest: string): Promise<void> => {
  if (projectId === '') return
  setDialogOpen(false)
  await runBusy(setBusy, state.fail, async () => {
   // 网页没有客户端载荷编辑：模型工具已直接落盘，导出前再 save 会拿旧载荷覆盖新页面。
   if (deps.kind !== 'page') await save()
   const result = await deps.client.exportStation(projectId, dest)
   state.setNotice(`已导出 ${result.files.length} 个文件 · ${result.degraded.join(' / ')}`)
  })
 }
 const dialog = dialogOpen && Dialog !== null ? exportDialogNode(deps, Dialog, { busy, setDialogOpen, confirmExport }) : null
 return { exportBusy: busy, runExport, dialog }
}

function exportDialogNode(deps: StationDeps, Dialog: unknown, args: {
 busy: boolean
 setDialogOpen: (open: boolean) => void
 confirmExport: (dest: string) => Promise<void>
}): unknown {
 const kindName = deps.kind === 'page' ? '网页' : deps.kind === 'card' ? '卡片' : '文字'
 return deps.React.createElement(Dialog as never, {
  title: `导出${kindName}`,
  items: exportItemsOf(deps.kind),
  busy: args.busy,
  pick: (defaultPath: string) => deps.sessions?.pickFolder(defaultPath) ?? Promise.resolve(null),
  onCancel: () => args.setDialogOpen(false),
  onConfirm: (dest: string) => void args.confirmExport(dest),
 })
}
