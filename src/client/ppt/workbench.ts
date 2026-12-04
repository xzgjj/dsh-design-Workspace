/**
 * 演示文稿融合工作台（P27）：左对话 320px + 右侧五页签。
 *
 * 数据层走 `view.ts` 的 hooks（加载/保存/撤销/导出/样式目录）；
 * 本组件只负责：起 hooks → 交给 `wb-assemble` 拼成页签入参 → 交给 `wbShell` 排版。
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
import { wbShell, type WbTab } from './wb-shell.js'

type PanelMap = Record<WbTab, unknown>

/**
 * 创建融合工作台组件。
 *
 * @param deps - React、翻译、状态仓、HTTP 客户端与对话。
 */
export function createPptWorkbench(deps: PptDeps): unknown {
  const client = deps.client
  const ExportDialog = createExportDialog(deps)

  return function PptWorkbench(): unknown {
    const R = deps.React
    const el = R.createElement
    const projectId = deps.store.get().selectedProject ?? ''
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

    const apply = async (ops: Array<Record<string, unknown>>, message: string, slideId?: string): Promise<void> => {
      if (state.project === null) return
      try {
        const result = await client.applyOps(projectId, state.project.meta.revision, ops)
        await state.reload(slideId ?? selectedId)
        state.setNotice(`${message} · R${result.revision}`)
      } catch (error: unknown) {
        // 冲突升级成横幅（带刷新重试），其余错误仍走一句提示，不吞掉。
        if (conflict.capture(error)) return
        state.setNotice(describeError(error))
      }
    }

    if (projectId === '') {
      return el('div', { className: 'dsd-wb dsd-wb-empty' }, el('p', null, state.notice || '请先从作品库或对话计划选定一份演示文稿'))
    }

    const derived = assembleDerived(state.project === null ? null : state.project.deck, data.dataId, data.draft, data.scenarios)
    const activeValues = derived.values
    const contentActions = contentCallbacks(apply, selectedId, slides.length, state.setNotice)
    const styleActions = styleCallbacks(apply)

    const content = contentPanel(assembleContent({
      React: R, project: state.project, liveUrl: live.url, liveError: live.error, selected,
      refine, setRefine, view, setView: setView as never,
      titleDraft: state.titleDraft, bodyDraft: state.bodyDraft, setTitleDraft: state.setTitleDraft, setBodyDraft: state.setBodyDraft,
      notes, setNotes, save: () => void editor.save(), saving: editor.busy,
      pick: pick.pick, pickDraft: pick.pickDraft, setPickDraft: pick.setPickDraft, select: state.setSelectedId,
      callbacks: {
        ...contentActions,
        onFrameLoad: themes.onFrameLoad,
        commitPick: () => {
          const match = pick.pick?.match
          if (match != null) {
            const op = pickOp(match, pick.pickDraft)
            void apply([op as unknown as Record<string, unknown>], '画面文字已改', match.slide.id)
          }
          pick.setPick(null)
        },
        cancelPick: () => pick.setPick(null),
      },
    }))

    const style = stylePanel(assembleStyle({
      React: R, catalog: styles, deck: state.project?.deck, meta: state.project?.meta ?? null,
      themes: themes.items, customId: themes.customId, draft: themes.draft, busy: themes.busy,
      ...styleActions,
      onPickCustom: themes.pick, onDraft: (key, value) => themes.setDraft(current => ({ ...current, [key]: value })),
      onCreate: () => void themes.create(), onSave: () => void themes.save(), onDelete: () => void themes.remove(),
      onApplyCustom: () => themes.broadcast(themes.items.find(item => item.id === themes.customId) ?? null),
    }))

    const check = checkPanel(assembleCheck({
      React: R,
      result: derived.review,
      engineQuality: actions.exportView?.quality ?? null,
      artifacts: actions.exportView?.files ?? [],
      exportedRevision: actions.exportView?.revision ?? 0,
      revision,
      onJump: slideId => { state.setSelectedId(slideId); setTab('content'); setRefine(true) },
      onRefresh: () => state.setNotice('检查已刷新'),
      onExport: () => actions.exportNow(),
    }))

    const rehearseNode = rehearsePanel(assembleRehearse({
      React: R, liveUrl: live.url, liveError: live.error, slides,
      index: rehearse.index, running: rehearse.running, elapsed: rehearse.elapsed, notes: slides[rehearse.index]?.notes ?? '',
      onIndex: rehearse.setIndex, onNotes: setNotes, onToggle: rehearse.toggle, onReset: rehearse.reset,
      onSaveNotes: () => void apply([{ type: 'update-slide', slideId: slides[rehearse.index]?.id, patch: { notes } }], '备注已保存'),
      onFrameLoad: themes.onFrameLoad,
    }))

    const dataNode = dataPanel(assembleData({
      React: R, items: derived.chartItems, activeId: derived.activeData?.slide.id ?? '', values: activeValues, scenarios: data.scenarios,
      projected: derived.sim?.projected ?? [], baseTotal: derived.sim?.baseTotal ?? 0, peak: derived.sim?.peak ?? 1, busy: false,
      onPick: data.setDataId,
      onCell: (index, value) => data.setCell(derived.activeData?.slide.id ?? '', activeValues, index, value),
      onScenario: data.editScenario, onAddScenario: data.addScenario, onRemoveScenario: data.removeScenario,
      onApply: () => {
        if (derived.activeData === undefined) return
        const op = chartOp(derived.activeData.slide, activeValues)
        if (op !== null) void apply([op as unknown as Record<string, unknown>], '基准已写回图表')
      },
    }))

    useWbDirectApply(R, pick, applyMode, apply)
    const toggleMode = (): void => { const next: WbApplyMode = applyMode === 'direct' ? 'preview' : 'direct'; setApplyMode(next); writeApplyMode(next) }
    const panels: PanelMap = { content, style, check, rehearse: rehearseNode, data: dataNode }
    const rail = Inline === null
      ? el('div', { className: 'dsd-wb-rail-empty' }, el('p', null, '这里常驻对话：先说改哪页、改什么，再在右侧确认。'), el('p', { className: 'dsd-wb-hint' }, '当前宿主没有对话客户端，右侧编辑照常可用。'))
      : el('div', { className: 'dsd-wb-thread' }, el(Inline as never, { session: workspace.session, onBusy: workspace.setChatBusy }), el('p', { className: 'dsd-wb-rail-hint' }, '对话改稿：预览后确认，或直接应用后可撤销。'))

    return el('div', { className: 'dsd-wb-host' },
      wbShell(assembleShell({
        React: R, title: state.project?.meta.title ?? '演示文稿', revision,
        engineOk: state.engine === null ? null : state.engine.ok,
        notice: state.notice, busy: editor.busy || actions.busy || themes.busy,
        tab, setTab,
        onBack: () => { deps.store.setSelectedProject(null); deps.store.setPage('works') },
        onUndo: () => void undo.undoNow(), onExport: () => actions.exportNow(), onRefresh: live.reload, applyMode, onToggleMode: toggleMode,
        onImportOpen: importer.start,
        conflict: conflict.message,
        onConflictRetry: () => { conflict.clear(); void state.reload(); live.reload() },
        importBar: importer.open ? importBar({ React: R, state: importer }) : null,
        rail, body: panels[tab],
      })),
      actions.dialog, workspace.panel,
    )
  }
}

