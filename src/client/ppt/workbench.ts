/**
 * 演示文稿融合工作台（P27）：左对话 320px + 右侧五页签。
 *
 * 数据层走 `view.ts` 的 hooks（加载/保存/撤销/导出/样式目录）；
 * 本组件只负责：起 hooks → 交给 `wb-assemble` 拼成页签入参 → 交给 `wbShell` 排版。
 *
 * 分层（P31-C6）：取数与选择态（useWorkbenchModel）、各页签（contentOf/styleOf/…）、
 * 外壳入参（shellPropsOf）三段分开，装配函数不再堆满每个页签的参数。
 */

import { chartOp } from '../../shared/ppt-data.js'
import { pickOp } from '../../shared/ppt-pick.js'
import type { PptDeps } from './view.js'
import { usePptExport, usePptProject, usePptSave, usePptStyles, usePptUndo } from './view.js'
import { createExportDialog } from '../conversation/export-dialog.js'
import { ensureInlineComponent } from '../conversation/inline-host.js'
import { describeError } from '../http.js'
import { useStationWorkspace } from '../station/workspace.js'
import { readApplyMode, useWbConflict, useWbData, useWbDirectApply, useWbImport, useWbLive, useWbPick, useWbRehearse, useWbThemes, writeApplyMode, type WbApplyMode } from './wb-hooks.js'
import { contentCallbacks, styleCallbacks } from './wb-actions.js'
import { importBar } from './wb-import.js'
import { assembleCheck, assembleContent, assembleData, assembleDerived, assembleRehearse, assembleShell, assembleStyle } from './wb-assemble.js'
import { contentPanel } from './wb-content.js'
import { checkPanel, dataPanel, rehearsePanel, stylePanel } from './wb-panels.js'
import { wbShell, type WbShellContext, type WbTab } from './wb-shell.js'

type PanelMap = Record<WbTab, unknown>

/** 取数与选择态：一次起齐 hooks，页签构造只读这个对象。 */
function useWorkbenchModel(deps: PptDeps, client: PptDeps['client'], projectId: string, ExportDialog: unknown) {
  const R = deps.React
  const state = usePptProject(deps, projectId)
  const editor = usePptSave(deps, client, state)
  const undo = usePptUndo(deps, client, state)
  const actions = usePptExport(deps, client, state, editor.save, ExportDialog)
  const styles = usePptStyles(deps, client, projectId)
  const workspace = useStationWorkspace(deps)
  const inlineRef = R.useRef<unknown>(null)
  const Inline = ensureInlineComponent(deps, inlineRef)
  const [tab, setTab] = R.useState<WbTab>('content')
  const [refine, setRefine] = R.useState<boolean>(false)
  const [view, setView] = R.useState<'render' | 'structure' | 'side' | 'safe'>('render')
  const [notes, setNotes] = R.useState<string>('')
  const [applyMode, setApplyMode] = R.useState<WbApplyMode>(readApplyMode())
  const revision = state.project?.meta.revision ?? 0
  const slides = state.project?.deck.slides ?? []
  const selected = slides.find(item => item.id === state.selectedId) ?? slides[0]
  const selectedId = selected?.id ?? ''
  const live = useWbLive(R, deps.fetchImpl, projectId, revision)
  const themes = useWbThemes(R, deps.fetchImpl, projectId, state.setNotice)
  const pick = useWbPick(R, state.project, state.setNotice)
  const rehearse = useWbRehearse(R, slides.length, tab)
  const data = useWbData(R, slides)
  const conflict = useWbConflict(R)
  const importer = useWbImport(R, client, state.setNotice, id => deps.store.setSelectedProject(id))

  R.useEffect(() => { setNotes(selected?.notes ?? '') }, [selectedId])

  return {
    R, state, editor, undo, actions, styles, workspace, Inline,
    tab, setTab, refine, setRefine, view, setView, notes, setNotes, applyMode, setApplyMode,
    revision, slides, selected, selectedId, live, themes, pick, rehearse, data, conflict, importer,
  }
}

/** 一次改稿：成功刷新并提示 revision；冲突升级成横幅，其余错误只提示。 */
function makeApply(options: {
  client: PptDeps['client']
  state: ReturnType<typeof usePptProject>
  conflict: ReturnType<typeof useWbConflict>
  projectId: string
  selectedId: string
}) {
  return async (ops: Array<Record<string, unknown>>, message: string, slideId?: string): Promise<void> => {
    const { state, conflict, client, projectId, selectedId } = options
    if (state.project === null) return
    try {
      const result = await client.applyOps(projectId, state.project.meta.revision, ops)
      await state.reload(slideId ?? selectedId)
      state.setNotice(`${message} · R${result.revision}`)
    } catch (error: unknown) {
      if (conflict.capture(error)) return
      state.setNotice(describeError(error))
    }
  }
}

type Model = ReturnType<typeof useWorkbenchModel>
type Apply = ReturnType<typeof makeApply>

/** 内容页签：画面预览 + 文字编辑 + 换图。 */
function contentOf(m: Model, apply: Apply, derived: ReturnType<typeof assembleDerived>): unknown {
  const actions = contentCallbacks(apply, m.selectedId, m.slides.length, m.state.setNotice)
  return contentPanel(assembleContent({
    React: m.R, project: m.state.project, liveUrl: m.live.url, liveError: m.live.error, selected: m.selected,
    refine: m.refine, setRefine: m.setRefine, view: m.view, setView: m.setView as never,
    titleDraft: m.state.titleDraft, bodyDraft: m.state.bodyDraft, setTitleDraft: m.state.setTitleDraft, setBodyDraft: m.state.setBodyDraft,
    notes: m.notes, setNotes: m.setNotes, save: () => void m.editor.save(), saving: m.editor.busy,
    pick: m.pick.pick, pickDraft: m.pick.pickDraft, setPickDraft: m.pick.setPickDraft, select: m.state.setSelectedId,
    callbacks: {
      ...actions,
      onFrameLoad: m.themes.onFrameLoad,
      commitPick: () => {
        const match = m.pick.pick?.match
        if (match != null) {
          const op = pickOp(match, m.pick.pickDraft)
          void apply([op as unknown as Record<string, unknown>], '画面文字已改', match.slide.id)
        }
        m.pick.setPick(null)
      },
      cancelPick: () => m.pick.setPick(null),
    },
  }))
}

/** 样式页签：目录、当前主题、自定义主题的增改删与广播。 */
function styleOf(m: Model, apply: Apply): unknown {
  const themes = m.themes
  return stylePanel(assembleStyle({
    React: m.R, catalog: m.styles, deck: m.state.project?.deck, meta: m.state.project?.meta ?? null,
    themes: themes.items, customId: themes.customId, draft: themes.draft, busy: themes.busy,
    ...styleCallbacks(apply),
    onPickCustom: themes.pick, onDraft: (key, value) => themes.setDraft(current => ({ ...current, [key]: value })),
    onCreate: () => void themes.create(), onSave: () => void themes.save(), onDelete: () => void themes.remove(),
    onApplyCustom: () => themes.broadcast(themes.items.find(item => item.id === themes.customId) ?? null),
  }))
}

/** 检查页签：结构检查 + 导出质量；跳转回到内容页并展开精修。 */
function checkOf(m: Model, derived: ReturnType<typeof assembleDerived>): unknown {
  return checkPanel(assembleCheck({
    React: m.R,
    result: derived.review,
    engineQuality: m.actions.exportView?.quality ?? null,
    artifacts: m.actions.exportView?.files ?? [],
    exportedRevision: m.actions.exportView?.revision ?? 0,
    revision: m.revision,
    onJump: slideId => { m.state.setSelectedId(slideId); m.setTab('content'); m.setRefine(true) },
    onRefresh: () => m.state.setNotice('检查已刷新'),
    onExport: () => m.actions.exportNow(),
  }))
}

/** 排练页签：翻页、计时与备注保存。 */
function rehearseOf(m: Model, apply: Apply): unknown {
  return rehearsePanel(assembleRehearse({
    React: m.R, liveUrl: m.live.url, liveError: m.live.error, slides: m.slides,
    index: m.rehearse.index, running: m.rehearse.running, elapsed: m.rehearse.elapsed,
    notes: m.slides[m.rehearse.index]?.notes ?? '',
    onIndex: m.rehearse.setIndex, onNotes: m.setNotes, onToggle: m.rehearse.toggle, onReset: m.rehearse.reset,
    onSaveNotes: () => void apply([{ type: 'update-slide', slideId: m.slides[m.rehearse.index]?.id, patch: { notes: m.notes } }], '备注已保存'),
    onFrameLoad: m.themes.onFrameLoad,
  }))
}

/** 图表基准写回：没有数据页就什么都不做。 */
function writeBackChart(derived: ReturnType<typeof assembleDerived>, apply: Apply): void {
  if (derived.activeData === undefined) return
  const op = chartOp(derived.activeData.slide, derived.values)
  if (op !== null) void apply([op as unknown as Record<string, unknown>], '基准已写回图表')
}

/** 数据页签：图表数值、情景与基准写回。 */
function dataOf(m: Model, apply: Apply, derived: ReturnType<typeof assembleDerived>): unknown {
  return dataPanel(assembleData({
    React: m.R, items: derived.chartItems, activeId: derived.activeData?.slide.id ?? '', values: derived.values, scenarios: m.data.scenarios,
    projected: derived.sim?.projected ?? [], baseTotal: derived.sim?.baseTotal ?? 0, peak: derived.sim?.peak ?? 1, busy: false,
    onPick: m.data.setDataId,
    onCell: (index, value) => m.data.setCell(derived.activeData?.slide.id ?? '', derived.values, index, value),
    onScenario: m.data.editScenario, onAddScenario: m.data.addScenario, onRemoveScenario: m.data.removeScenario,
    onApply: () => writeBackChart(derived, apply),
  }))
}

/** 左栏常驻对话；宿主没有对话客户端时给一句说明，右侧编辑照常可用。 */
function railOf(m: Model): unknown {
  const el = m.R.createElement
  if (m.Inline === null) {
    return el('div', { className: 'dsd-wb-rail-empty' },
      el('p', null, '这里常驻对话：先说改哪页、改什么，再在右侧确认。'),
      el('p', { className: 'dsd-wb-hint' }, '当前宿主没有对话客户端，右侧编辑照常可用。'))
  }
  return el('div', { className: 'dsd-wb-thread' },
    el(m.Inline as never, { session: m.workspace.session, onBusy: m.workspace.setChatBusy }),
    el('p', { className: 'dsd-wb-rail-hint' }, '对话改稿：预览后确认，或直接应用后可撤销。'))
}

/** 外壳入参：标题、引擎状态、页签、返回/撤销/导出与冲突横幅。 */function shellPropsOf(deps: PptDeps, m: Model, panels: PanelMap, toggleMode: () => void): WbShellContext {
  const importer = m.importer
  return {
    React: m.R, title: m.state.project?.meta.title ?? '演示文稿', revision: m.revision,
    engineOk: m.state.engine === null ? null : m.state.engine.ok,
    notice: m.state.notice, busy: m.editor.busy || m.actions.busy || m.themes.busy,
    tab: m.tab, setTab: m.setTab,
    onBack: () => { deps.store.setSelectedProject(null); deps.store.setPage('works') },
    onUndo: () => void m.undo.undoNow(), onExport: () => m.actions.exportNow(), onRefresh: m.live.reload,
    applyMode: m.applyMode, onToggleMode: toggleMode,
    onImportOpen: importer.start,
    conflict: m.conflict.message,
    onConflictRetry: () => { m.conflict.clear(); void m.state.reload(); m.live.reload() },
    importBar: importer.open ? importBar({ React: m.R, state: importer }) : null,
    rail: railOf(m), body: panels[m.tab],
  }
}

/** 工作台本体：取数 → 各页签 → 外壳。 */
function workbenchView(deps: PptDeps, client: PptDeps['client'], ExportDialog: unknown): unknown {
  const projectId = deps.store.get().selectedProject ?? ''
  const m = useWorkbenchModel(deps, client, projectId, ExportDialog)
  const el = m.R.createElement
  // 所有 hook 必须在任何 return 之前跑完：工程从"空"变成"有"时会多渲染一帧，
  // 一旦 hook 数量变化，React 抛 "Rendered more hooks than during the previous render."，
  // 整块区域直接变白（曾把 useWbDirectApply 放在早退之后，就是这个症状）。
  const apply = makeApply({ client, state: m.state, conflict: m.conflict, projectId, selectedId: m.selectedId })
  useWbDirectApply(m.R, m.pick, m.applyMode, apply)
  if (m.state.project === null) {
    // 空白页是最差的失败态：加载中、失败、未选工程都给出可读原因与动作。
    const failed = m.state.notice !== '' && !m.state.loading
    return el('div', { className: 'dsd-wb-state' },
      el('div', { className: 'dsd-wb-state-card' },
        el('p', { className: 'dsd-wb-state-title' }, m.state.loading ? '正在打开演示文稿…' : failed ? '这份演示文稿打不开' : '还没有选中演示文稿'),
        el('p', { className: 'dsd-wb-state-text' }, m.state.loading ? `工程 ${projectId || '—'} · 正在读取稿件与实时帧` : failed ? (m.state.notice || '读取失败') : '从作品库挑一份，或在对话里说清需求让我直接建稿。'),
        el('div', { className: 'dsd-wb-state-actions' },
          m.state.loading ? null : el('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', onClick: () => void m.state.reload() }, '重试'),
          el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: () => { deps.store.setSelectedProject(null); deps.store.setPage('works') } }, '去作品库'),
        ),
      ),
    )
  }
  const derived = assembleDerived(m.state.project.deck, m.data.dataId, m.data.draft, m.data.scenarios)
  const panels: PanelMap = {
    content: contentOf(m, apply, derived),
    style: styleOf(m, apply),
    check: checkOf(m, derived),
    rehearse: rehearseOf(m, apply),
    data: dataOf(m, apply, derived),
  }
  const toggleMode = (): void => {
    const next: WbApplyMode = m.applyMode === 'direct' ? 'preview' : 'direct'
    m.setApplyMode(next)
    writeApplyMode(next)
  }
  return el('div', { className: 'dsd-wb-host' },
    wbShell(assembleShell(shellPropsOf(deps, m, panels, toggleMode))),
    m.actions.dialog, m.workspace.panel,
  )
}

/**
 * 创建融合工作台组件。
 *
 * @param deps - React、翻译、状态仓、HTTP 客户端与对话。
 */
export function createPptWorkbench(deps: PptDeps): unknown {
  const client = deps.client
  const ExportDialog = createExportDialog(deps)
  return function PptWorkbench(): unknown {
    return workbenchView(deps, client, ExportDialog)
  }
}
