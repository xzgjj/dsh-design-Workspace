/**
 * PPT 工位的纯渲染层：页轨、单页画布、右侧设计台、顶栏与整体网格。
 *
 * 与 `view.ts` 分开的原因：hooks 负责请求与状态，渲染只认"传入的东西"。
 * 两者分开后，排版改动不必碰协议，协议改动也不必碰排版。
 */

import type { EngineStatusView, ExportView, FrameCandidate, Slide, WorkbenchProject } from '../../shared/contract.js'
import type { ReactApi } from '../types.js'
import type { ExportJobView, StyleCatalogView } from './client.js'

type Density = 'airy' | 'balanced' | 'compact'

function formatBytes(bytes: number): string {
 if (bytes < 1024) return `${bytes} B`
 if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
 return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function itemsText(slide: Slide): string {
 return (slide.items ?? []).map(item => item.text ?? '').join('\n')
}

export function slidesOf(project: WorkbenchProject | null): Slide[] {
 return project?.deck.slides ?? []
}

function pptRail(React: ReactApi, slides: Slide[], selectedId: string, onSelect: (slide: Slide) => void): unknown {
 const el = (tag: string, props?: Record<string, unknown> | null, ...children: unknown[]): unknown => React.createElement(tag, props ?? null, ...children)
 return el('aside', { className: 'dsd-ppt-rail', 'aria-label': '页面' },
  el('p', { className: 'dsd-ppt-rail-title' }, `共 ${slides.length} 页`),
  ...slides.map((slide, index) => el('button', {
   type: 'button', key: slide.id,
   className: `dsd-ppt-thumb${slide.id === selectedId ? ' is-active' : ''}`,
   'aria-pressed': slide.id === selectedId,
   onClick: () => onSelect(slide),
  },
  el('span', { className: 'dsd-ppt-thumb-no' }, String(index + 1).padStart(2, '0')),
  el('span', { className: 'dsd-ppt-thumb-title' }, slide.title || '未命名页'),
  el('span', { className: 'dsd-ppt-thumb-layout' }, slide.layout)),
  ),
 )
}

function valueOf(event: Record<string, unknown>): string {
 return String((event.target as { value?: string } | undefined)?.value ?? '')
}

function pptCanvas(React: ReactApi, title: string, body: string, aspect: string, ref: { current: HTMLElement | null }, onTitle: (value: string) => void, onBody: (value: string) => void, onKeyDown: (event: Record<string, unknown>) => void): unknown {
 const el = (tag: string, props?: Record<string, unknown> | null, ...children: unknown[]): unknown => React.createElement(tag, props ?? null, ...children)
 return el('div', { className: 'dsd-ppt-canvas', ref, tabIndex: 0, onKeyDown },
  el('div', { className: 'dsd-ppt-canvas-inner', 'data-aspect': aspect },
   el('input', { className: 'dsd-ppt-title', value: title, 'aria-label': '页标题', onChange: (event: Record<string, unknown>) => onTitle(valueOf(event)) }),
   el('textarea', { className: 'dsd-ppt-body', value: body, rows: 8, 'aria-label': '页内要点，每行一条', placeholder: '每行一条要点', onChange: (event: Record<string, unknown>) => onBody(valueOf(event)) }),
   el('p', { className: 'dsd-ppt-hint' }, '600ms 自动保存 · ⌘/Ctrl+S 立即保存 · Esc 退出编辑'),
  ),
 )
}

/** 右侧设计台的全部入参；显式写出来，免得渲染层反过来依赖 hooks 的返回类型。 */
export interface PptSideProps {
 slide: Slide | undefined
 catalog: StyleCatalogView | null
 density: Density
 frames: FrameCandidate[]
 exportView: ExportView | null
 job: ExportJobView | null
 busy: boolean
 engineOk: boolean
 onFrames: () => void
 onAdopt: (frame: FrameCandidate) => void
 onExport: () => void
 onPreview: () => void
 onTheme: (themeId: string) => void
 onLayout: (layout: string) => void
 onDensity: (density: Density) => void
 onJob: () => void
 onJobCancel: () => void
}

type El = (tag: string, props?: Record<string, unknown> | null, ...children: unknown[]) => unknown

function group(el: El, key: string, title: string, body: unknown[]): unknown {
 return el('section', { className: 'dsd-design-group', key, 'data-group': key }, el('h3', null, title), ...body)
}

function pageGroup(el: El, props: PptSideProps): unknown {
 const slide = props.slide
 return group(el, 'page', '页面', [
  el('p', { className: 'dsd-design-value' }, slide === undefined ? '未选中页' : `${slide.title || '未命名页'} · ${slide.layout}`),
  el('div', { className: 'dsd-design-chips' },
   ...['cover', 'bullets', 'comparison', 'cards'].map(layout => el('button', {
    key: layout,
    type: 'button',
    className: 'dsd-mini-chip',
    'data-active': String(slide?.layout === layout),
    disabled: props.busy || slide === undefined,
    onClick: () => props.onLayout(layout),
   }, layout)),
  ),
 ])
}

function themeGroup(el: El, props: PptSideProps, catalogNote: string, themes: StyleCatalogView['themes']): unknown {
 return group(el, 'theme', '主题', [
  el('p', { className: 'dsd-design-note' }, catalogNote),
  el('div', { className: 'dsd-design-chips' },
   ...themes.slice(0, 8).map(theme => el('button', {
    key: theme.id,
    type: 'button',
    className: 'dsd-mini-chip',
    title: theme.note ?? theme.name,
    disabled: props.busy,
    onClick: () => props.onTheme(theme.id),
   }, theme.name)),
  ),
 ])
}

function typeGroup(el: El): unknown {
 return group(el, 'type', '字体与配色', [
  el('div', { className: 'dsd-design-row' }, el('span', null, '字体'), el('strong', null, '随主题（引擎托管）')),
  el('div', { className: 'dsd-design-row' }, el('span', null, '配色'), el('strong', null, '随主题（引擎托管）')),
  el('p', { className: 'dsd-design-note' }, '字体与配色不在画布上逐项改，避免"改一处、别处不跟着变"。'),
 ])
}

function densityGroup(el: El, props: PptSideProps): unknown {
 const labels: Record<string, string> = { airy: '疏朗', balanced: '均衡', compact: '紧凑' }
 const current = labels[props.density]
 return group(el, 'density', '密度', [
  el('div', { className: 'dsd-design-chips' },
   ...(['airy', 'balanced', 'compact'] as const).map(value => el('button', {
    key: value,
    type: 'button',
    className: 'dsd-mini-chip',
    'data-active': String(props.density === value),
    onClick: () => props.onDensity(value),
   }, labels[value])),
  ),
  el('p', { className: 'dsd-design-note' }, `密度决定候选画框的留白，当前 ${current}；采用后才写入工程。`),
 ])
}

function framesGroup(el: El, props: PptSideProps): unknown {
 return group(el, 'frames', '候选画框', [
  el('button', { type: 'button', className: 'dsd-btn', disabled: props.busy, onClick: props.onFrames }, '出候选'),
  ...props.frames.map(frame => el('div', { className: 'dsd-ppt-frame', key: frame.id },
   el('span', { className: 'dsd-ppt-frame-name' }, `${frame.layout} · ${frame.density}`),
   el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', disabled: props.busy, onClick: () => props.onAdopt(frame) }, '采用'),
  )),
 ])
}

function jobRow(el: El, props: PptSideProps, job: ExportJobView): unknown {
 const active = job.state === 'queued' || job.state === 'running'
 return el('div', { className: 'dsd-job', 'data-state': job.state },
  el('span', null, `任务 ${job.state}`),
  job.error === null ? null : el('span', { className: 'dsd-ppt-meta' }, job.error),
  active ? el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: props.onJobCancel }, '取消') : null,
 )
}

function exportGroup(el: El, props: PptSideProps): unknown {
 const job = props.job
 const files = props.exportView
 return group(el, 'export', '导出与预览', [
  el('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', disabled: props.busy || !props.engineOk, onClick: props.onExport }, '导出 HTML / PPTX'),
  el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', disabled: !props.engineOk, onClick: props.onJob }, '后台导出（队列）'),
  job === null ? null : jobRow(el, props, job),
  el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: props.onPreview }, '沙箱预览'),
  files === null ? null : el('ul', { className: 'dsd-ppt-files' },
   ...files.files.map(file => el('li', { key: file.path }, el('span', null, file.name), el('span', { className: 'dsd-ppt-meta' }, formatBytes(file.bytes)))),
  ),
 ])
}

function catalogNoteOf(catalog: PptSideProps['catalog']): string {
 if (catalog === null) return '样式目录读取中…'
 if (!catalog.available) return catalog.reason ?? '引擎未暴露样式清单'
 return `引擎提供 ${catalog.themes.length} 主题 / ${catalog.blueprints.length} 蓝图 / ${catalog.templates.length} 范本`
}

function pptSide(React: ReactApi, props: PptSideProps): unknown {
 const el: El = (tag, props2, ...children) => React.createElement(tag, props2 ?? null, ...children)
 const catalog = props.catalog ?? null
 const themeList = catalog?.themes ?? []
 const catalogNote = catalogNoteOf(catalog)

 return el('aside', { className: 'dsd-ppt-side dsd-design', 'aria-label': '设计台' },
  pageGroup(el, props),
  themeGroup(el, props, catalogNote, themeList),
  typeGroup(el),
  densityGroup(el, props),
  framesGroup(el, props),
  exportGroup(el, props),
 )
}

function selectPptSlide(editor: { save: () => Promise<void> }, setters: { select: (id: string) => void; title: (value: string) => void; body: (value: string) => void }, slide: Slide): void {
 void editor.save()
 setters.select(slide.id)
 setters.title(slide.title)
 setters.body(itemsText(slide))
}

function handlePptKey(event: Record<string, unknown>, save: () => Promise<void>, closePreview: () => void): void {
 const key = String(event.key ?? '')
 if ((event.ctrlKey === true || event.metaKey === true) && key.toLowerCase() === 's') {
  (event as { preventDefault?: () => void }).preventDefault?.()
  void save()
  return
 }
 if (key === 'Escape') closePreview()
}

function pptBadge(React: ReactApi, engine: EngineStatusView | null): unknown {
 if (engine === null) return React.createElement('span', { className: 'dsd-ppt-meta' }, '引擎探测中…')
 return React.createElement('span', { className: `dsd-ppt-meta${engine.ok ? '' : ' is-warn'}`, 'data-engine': String(engine.ok) }, engine.ok ? `引擎 ${engine.packageVersion ?? '已就绪'}` : '引擎未接通')
}

function anyBusy(values: boolean[]): boolean {
 return values.some(Boolean)
}

export interface PptBarContext {
 React: ReactApi
 engine: EngineStatusView | null
 revision: number
 notice: string
 title: string
 onBack: () => void
 onUndo: () => void
 chatOpen: boolean
 hasChat: boolean
 workspaceOpen: boolean
 hasWorkspace: boolean
 onToggleWorkspace: () => void
 onToggleChat: () => void
}

export function pptBar(context: PptBarContext): unknown {
 const { React } = context
 return React.createElement('div', { className: 'dsd-ppt-bar' },
  React.createElement('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: context.onBack }, '作品库'),
  // 打开的是"某一份演示文稿"，标题必须是作品名，而不是"演示文稿"这类工位名。
  React.createElement('strong', { className: 'dsd-station-title' }, context.title),
  React.createElement('span', { className: 'dsd-ppt-rev' }, `R${context.revision}`),
  pptBadge(React, context.engine),
  context.notice === '' ? null : React.createElement('span', { className: 'dsd-ppt-notice', role: 'status' }, context.notice),
  context.hasWorkspace
   ? React.createElement('button', {
      type: 'button',
      className: `dsd-btn dsd-btn-quiet${context.workspaceOpen ? ' is-active' : ''}`,
      'aria-expanded': String(context.workspaceOpen),
      onClick: context.onToggleWorkspace,
     }, '工作区')
   : null,
  context.hasChat
   ? React.createElement('button', {
      type: 'button',
      className: `dsd-btn dsd-btn-quiet${context.chatOpen ? ' is-active' : ''}`,
      'aria-pressed': String(context.chatOpen),
      onClick: context.onToggleChat,
     }, context.chatOpen ? '收起对话' : '对话')
   : null,
  React.createElement('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: context.onUndo }, '撤销'),
 )
}

/** 网格的入参：只描述"页轨 / 画布 / 设计台"需要的数据与回调。 */
export interface PptGridContext {
 React: ReactApi
 project: WorkbenchProject | null
 selectedId: string
 titleDraft: string
 bodyDraft: string
 setSelectedId: (id: string) => void
 setTitleDraft: (value: string) => void
 setBodyDraft: (value: string) => void
 editorSave: () => Promise<void>
 editorBusy: boolean
 frames: FrameCandidate[]
 framesBusy: boolean
 makeFrames: () => Promise<void>
 adopt: (frame: FrameCandidate) => Promise<void>
 exportView: ExportView | null
 actionsBusy: boolean
 exportNow: () => void
 previewUrl: string
 previewNow: () => Promise<void>
 closePreview: () => void
 undoBusy: boolean
 undoNow: () => Promise<void>
 styles: StyleCatalogView | null
 engineOk: boolean
 slide: Slide | undefined
 density: Density
 designBusy: boolean
 applyTheme: (themeId: string) => Promise<void>
 applyLayout: (layout: string) => Promise<void>
 setDensity: (density: Density) => void
 job: ExportJobView | null
 startJob: () => void
 cancelJob: () => Promise<void>
}

/** 画布比例：工程未载入时给 16:9，避免画布在首帧塌成 0 高。 */
function aspectOf(project: WorkbenchProject | null): string {
 return project?.deck.aspect ?? '16:9'
}

function sidePropsOf(context: PptGridContext, busy: boolean): PptSideProps {
 return {
  slide: context.slide,
  catalog: context.styles,
  density: context.density,
  frames: context.frames,
  exportView: context.exportView,
  job: context.job,
  busy,
  engineOk: context.engineOk,
  onFrames: () => void context.makeFrames(),
  onAdopt: frame => void context.adopt(frame),
  onExport: () => void context.exportNow(),
  onPreview: () => void context.previewNow(),
  onTheme: themeId => void context.applyTheme(themeId),
  onLayout: layout => void context.applyLayout(layout),
  onDensity: context.setDensity,
  onJob: () => void context.startJob(),
  onJobCancel: () => void context.cancelJob(),
 }
}

export function pptGrid(context: PptGridContext): unknown {
 const { React } = context
 const frameRef = React.useRef<HTMLElement | null>(null)
 const setters = { select: context.setSelectedId, title: context.setTitleDraft, body: context.setBodyDraft }
 const onKeyDown = (event: Record<string, unknown>): void => handlePptKey(event, context.editorSave, context.closePreview)
 const busy = anyBusy([context.editorBusy, context.framesBusy, context.actionsBusy, context.undoBusy, context.designBusy])
 return React.createElement('div', { className: 'dsd-ppt-grid' },
  pptRail(React, slidesOf(context.project), context.selectedId, slide => selectPptSlide({ save: context.editorSave }, setters, slide)),
  pptCanvas(React, context.titleDraft, context.bodyDraft, aspectOf(context.project), frameRef, context.setTitleDraft, context.setBodyDraft, onKeyDown),
  pptSide(React, sidePropsOf(context, busy)),
 )
}
