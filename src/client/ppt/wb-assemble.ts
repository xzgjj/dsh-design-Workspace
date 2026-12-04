/**
 * 把 hooks 的结果折成各页签需要的入参（纯装配，无副作用）。
 *
 * 单独成文件是为了让"一个页签怎么拼"可以逐页核对；
 * 组件里只留 hooks 与顺序，不再堆对象字面量。
 */

import type { Aspect, Deck, Slide, WorkbenchProject } from '../../shared/contract.js'
import type { ReviewResult } from '../../shared/ppt-review.js'
import { reviewDeck } from '../../shared/ppt-review.js'
import type { WbShellContext } from './wb-shell.js'
import { dataSlides, simulate, type SimScenario } from '../../shared/ppt-data.js'
import type { ReactApi } from '../types.js'
import type { StyleCatalogView } from './client.js'
import type { ThemeDraft, WorkspaceTheme } from './theme-client.js'
import type { WbPickView, WbContentContext } from './wb-content.js'
import type { WbCheckContext, WbDataContext, WbRehearseContext, WbStyleContext } from './wb-panels.js'


export interface ContentCallbacks {
  onAdd: () => void
  onDuplicate: () => void
  onDelete: () => void
  onMove: (to: number) => void
  onLayout: (layout: string) => void
  commitPick: () => void
  cancelPick: () => void
  onFrameLoad: () => void
}

export interface ContentInput {
  React: ReactApi
  project: WorkbenchProject | null
  liveUrl: string
  liveError: string
  selected: Slide | undefined
  refine: boolean
  setRefine: (value: boolean) => void
  view: WbContentContext['view']
  setView: WbContentContext['view'] extends never ? never : (view: WbContentContext['view']) => void
  titleDraft: string
  bodyDraft: string
  setTitleDraft: (value: string) => void
  setBodyDraft: (value: string) => void
  notes: string
  setNotes: (value: string) => void
  save: () => void
  saving: boolean
  pick: WbPickView | null
  pickDraft: string
  setPickDraft: (value: string) => void
  select: (id: string) => void
  callbacks: ContentCallbacks
}

/** 内容页签的入参：缺省值集中在这里，页签组件不写 `??`。 */
export function assembleContent(input: ContentInput): WbContentContext {
  return {
    React: input.React,
    project: input.project,
    liveUrl: input.liveUrl,
    liveError: input.liveError,
    selectedId: input.selected?.id ?? '',
    select: input.select,
    refine: input.refine,
    setRefine: input.setRefine,
    view: input.view,
    setView: input.setView,
    titleDraft: input.titleDraft,
    bodyDraft: input.bodyDraft,
    setTitleDraft: input.setTitleDraft,
    setBodyDraft: input.setBodyDraft,
    notes: input.notes,
    setNotes: input.setNotes,
    save: input.save,
    saving: input.saving,
    pick: input.pick,
    pickDraft: input.pickDraft,
    setPickDraft: input.setPickDraft,
    ...input.callbacks,
  }
}

export interface StyleInput {
  React: ReactApi
  catalog: StyleCatalogView | null
  deck: Deck | undefined
  meta: WorkbenchProject['meta'] | null
  themes: WorkspaceTheme[]
  customId: string
  draft: ThemeDraft
  busy: boolean
  onTheme: (id: string) => void
  onMaster: (id: string) => void
  onAspect: (aspect: Aspect) => void
  onPickCustom: (id: string) => void
  onDraft: (key: keyof ThemeDraft, value: string) => void
  onCreate: () => void
  onSave: () => void
  onDelete: () => void
  onApplyCustom: () => void
}

/** 风格与母版页签：主题清单与当前令牌。 */
export function assembleStyle(input: StyleInput): WbStyleContext {
  return {
    React: input.React,
    catalog: input.catalog,
    themes: input.catalog?.themes ?? [],
    themeId: input.deck?.theme ?? '',
    masterId: input.meta?.masterId ?? '',
    aspect: input.meta?.aspect ?? '16:9',
    customThemes: input.themes,
    customId: input.customId,
    draft: input.draft,
    busy: input.busy,
    onTheme: input.onTheme,
    onMaster: input.onMaster,
    onAspect: input.onAspect,
    onPickCustom: input.onPickCustom,
    onDraft: input.onDraft,
    onCreate: input.onCreate,
    onSave: input.onSave,
    onDelete: input.onDelete,
    onApplyCustom: input.onApplyCustom,
  }
}

/** 视觉检查页签。 */
export interface CheckInput {
  React: ReactApi
  result: ReviewResult | null
  engineQuality: WbCheckContext['engineQuality']
  artifacts: WbCheckContext['artifacts']
  exportedRevision: number
  revision: number
  onJump: (id: string) => void
  onRefresh: () => void
  onExport: () => void
}

/**
 * 视觉检查页签入参：检查结果 + 最近一次导出产物。
 *
 * @param input - 检查结果、导出产物与回调。
 */
export function assembleCheck(input: CheckInput): WbCheckContext {
  return {
    React: input.React,
    result: input.result ?? { ok: true, issues: [], counts: { error: 0, warn: 0, info: 0 }, summary: '还没加载稿件' },
    engineQuality: input.engineQuality,
    artifacts: input.artifacts,
    exportedRevision: input.exportedRevision,
    revision: input.revision,
    onJump: input.onJump,
    onRefresh: input.onRefresh,
    onExport: input.onExport,
  }
}

export interface RehearseInput {
  React: ReactApi
  liveUrl: string
  liveError: string
  slides: Slide[]
  index: number
  running: boolean
  elapsed: number
  notes: string
  onIndex: (index: number) => void
  onNotes: (value: string) => void
  onSaveNotes: () => void
  onToggle: () => void
  onReset: () => void
  onFrameLoad: () => void
}

/** 演练页签：一页画面 + 备注 + 计时。 */
export function assembleRehearse(input: RehearseInput): WbRehearseContext {
  const slide = input.slides[input.index]
  return {
    React: input.React,
    liveUrl: input.liveUrl,
    liveError: input.liveError,
    index: input.index,
    total: input.slides.length,
    title: slide?.title ?? '',
    notes: input.notes,
    running: input.running,
    elapsed: input.elapsed,
    onIndex: input.onIndex,
    onNotes: input.onNotes,
    onSaveNotes: input.onSaveNotes,
    onToggle: input.onToggle,
    onReset: input.onReset,
    onFrameLoad: input.onFrameLoad,
  }
}

export interface DataInput {
  React: ReactApi
  items: Array<{ slide: Slide; no: number; chart: { name: string; categories: string[]; values: number[] } }>
  activeId: string
  values: number[]
  scenarios: SimScenario[]
  projected: Array<{ name: string; values: number[]; total: number; deltaPct: number }>
  baseTotal: number
  peak: number
  busy: boolean
  onPick: (id: string) => void
  onCell: (index: number, value: string) => void
  onScenario: (index: number, patch: Partial<SimScenario>) => void
  onAddScenario: () => void
  onRemoveScenario: (index: number) => void
  onApply: () => void
}

/** 数据与推演页签。 */
export function assembleData(input: DataInput): WbDataContext {
  const active = input.items.find(item => item.slide.id === input.activeId) ?? input.items[0]
  return {
    React: input.React,
    slides: input.items.map(item => ({ id: item.slide.id, no: item.no, label: item.slide.title || '未命名页' })),
    activeId: active?.slide.id ?? '',
    categories: active?.chart.categories ?? [],
    values: input.values,
    unitLabel: active?.chart.name ?? '值',
    scenarios: input.scenarios,
    projected: input.projected,
    baseTotal: input.baseTotal,
    peak: input.peak,
    busy: input.busy,
    onPick: input.onPick,
    onCell: input.onCell,
    onScenario: input.onScenario,
    onAddScenario: input.onAddScenario,
    onRemoveScenario: input.onRemoveScenario,
    onApply: input.onApply,
  }
}

/** 页签共用派生值：检查结果、图表页清单、当前页草稿与推演。 */
export interface DerivedView {
  review: ReviewResult | null
  chartItems: ReturnType<typeof dataSlides>
  activeData: ReturnType<typeof dataSlides>[number] | undefined
  values: number[]
  sim: ReturnType<typeof simulate> | null
}

/**
 * 计算各页签共用的派生值。
 *
 * @param deck - 当前稿件；未加载时传 null。
 * @param dataId - 数据页当前选中的页。
 * @param draft - 数据页本地草稿，id 不匹配说明已换页。
 * @param scenarios - 情景列表。
 */
export function assembleDerived(deck: Deck | null, dataId: string, draft: { id: string; values: number[] } | null, scenarios: SimScenario[]): DerivedView {
  const chartItems = deck === null ? [] : dataSlides(deck)
  const activeData = chartItems.find(item => item.slide.id === dataId) ?? chartItems[0]
  const values = draft !== null && draft.id === activeData?.slide.id ? draft.values : activeData?.chart.values ?? []
  const sim = activeData === undefined ? null : simulate(activeData.chart.categories, values, scenarios)
  return { review: deck === null ? null : reviewDeck(deck), chartItems, activeData, values, sim }
}

/** 外壳入参原样透传：集中在这里只是为了让组件不再出现 `??`。 */
export function assembleShell(context: WbShellContext): WbShellContext {
  return context
}