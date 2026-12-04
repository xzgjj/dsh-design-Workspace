/**
 * 内容编辑页签：灯箱胶片 + 单页精修 + 双击改字。
 *
 * 排版贴 `dsh-ppt`：上方一条 16:9 胶片（当前页描边、页尾 NEW SLIDE），
 * 下方是主画面与精修面板；精修提供"成品 / 结构 / 并排 / 安全区"四路对照。
 * 画面本身只读，所有改字经回调走 op，不在 iframe 里改 DOM。
 */

import type { Slide, WorkbenchProject } from '../../shared/contract.js'
import { LAYOUT_GROUPS, LAYOUT_OPTIONS } from '../../shared/ppt-layouts.js'
import type { PickMatch } from '../../shared/ppt-pick.js'
import type { ReactApi } from '../types.js'
import { frameSrc } from './live-client.js'

export type RefineView = 'render' | 'structure' | 'side' | 'safe'

export interface WbPickView {
  match: PickMatch | null
  text: string
  index: number
  draft: string
}

export interface WbContentContext {
  React: ReactApi
  project: WorkbenchProject | null
  liveUrl: string
  liveError: string
  selectedId: string
  select: (id: string) => void
  refine: boolean
  setRefine: (value: boolean) => void
  view: RefineView
  setView: (view: RefineView) => void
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
  commitPick: () => void
  cancelPick: () => void
  onFrameLoad: (event: unknown) => void
  onAdd: () => void
  onDuplicate: () => void
  onDelete: () => void
  onMove: (to: number) => void
  onLayout: (layout: string) => void
}



function slideIndexOf(project: WorkbenchProject | null, id: string): number {
  const slides = project?.deck.slides ?? []
  const index = slides.findIndex(slide => slide.id === id)
  return index === -1 ? 0 : index
}

function filmCard(context: WbContentContext, slide: Slide, index: number): unknown {
  const el = context.React.createElement
  const active = slide.id === context.selectedId
  return el('div', { className: 'dsd-wb-card', key: slide.id, 'data-active': String(active) },
    el('button', { type: 'button', className: 'dsd-wb-card-hit', title: `第 ${index + 1} 页 · ${slide.title}`, onClick: () => context.select(slide.id) },
      el('span', { className: 'dsd-wb-card-num' }, String(index + 1).padStart(2, '0')),
      el('span', { className: 'dsd-wb-card-viewport' },
        context.liveUrl === ''
          ? el('span', { className: 'dsd-wb-card-fallback' }, slide.layout)
          : el('iframe', { className: 'dsd-wb-frame dsd-wb-thumb-frame', title: `第 ${index + 1} 页缩略`, src: frameSrc(context.liveUrl, index + 1), loading: 'lazy', sandbox: 'allow-scripts', onLoad: context.onFrameLoad }),
      ),
    ),
    el('div', { className: 'dsd-wb-card-meta' },
      el('span', { className: 'dsd-wb-card-title' }, slide.title || '未命名页'),
      el('span', { className: 'dsd-wb-card-layout' }, slide.layout),
    ),
    active
      ? el('div', { className: 'dsd-wb-card-tools' },
          el('button', { type: 'button', className: 'dsd-mini-chip', onClick: () => context.setRefine(true) }, '精修'),
          el('button', { type: 'button', className: 'dsd-mini-chip', onClick: context.onDuplicate }, '复制'),
          el('button', { type: 'button', className: 'dsd-mini-chip', onClick: context.onDelete }, '删除'),
        )
      : null,
  )
}

function filmStrip(context: WbContentContext): unknown {
  const el = context.React.createElement
  const slides = context.project?.deck.slides ?? []
  return el('div', { className: 'dsd-wb-film' },
    el('div', { className: 'dsd-wb-film-head' },
      el('span', null, `共 ${slides.length} 页`),
      el('span', { className: 'dsd-wb-hint' }, '点卡片切页 · 拖到末尾新建（双击卡片进入精修）'),
      context.refine ? el('button', { type: 'button', className: 'dsd-mini-chip', onClick: () => context.setRefine(false) }, '返回灯箱') : null,
    ),
    el('div', { className: 'dsd-wb-film-row' },
      ...slides.map((slide, index) => filmCard(context, slide, index)),
      el('button', { type: 'button', className: 'dsd-wb-card dsd-wb-new', onClick: context.onAdd },
        el('span', { className: 'dsd-wb-new-plus' }, '+'),
        el('span', null, 'NEW SLIDE'),
      ),
    ),
  )
}

function structureView(context: WbContentContext, slide: Slide | undefined): unknown {
  const el = context.React.createElement
  if (slide === undefined) return el('p', { className: 'dsd-wb-hint' }, '未选中页')
  const items = slide.items ?? []
  return el('div', { className: 'dsd-wb-structure' },
    el('p', { className: 'dsd-wb-structure-kicker' }, slide.kicker ?? slide.layout),
    el('h3', null, slide.title || '未命名页'),
    slide.takeaway === undefined ? null : el('p', { className: 'dsd-wb-structure-take' }, slide.takeaway),
    el('ul', null, ...items.map((item, index) => el('li', { key: `${slide.id}-${index}` }, item.text ?? ''))),
    (slide.chart as { categories?: unknown[] } | undefined)?.categories === undefined
      ? null
      : el('p', { className: 'dsd-wb-hint' }, `图表 ${(slide.chart as { categories?: unknown[] }).categories?.length ?? 0} 类`),
  )
}

function stageFrame(context: WbContentContext, slide: Slide | undefined, index: number, className: string): unknown {
  const el = context.React.createElement
  if (context.liveUrl === '') {
    return el('div', { className: `dsd-wb-stage-empty ${className}` }, context.liveError === '' ? '正在生成画面…' : context.liveError)
  }
  return el('div', { className: `dsd-wb-stage ${className}`, style: { aspectRatio: '16 / 9' } },
    el('iframe', {
      className: 'dsd-wb-frame', title: '当前页画面',
      src: frameSrc(context.liveUrl, index + 1), sandbox: 'allow-scripts', onLoad: context.onFrameLoad,
    }),
    context.view === 'safe' && context.refine
      ? el('div', { className: 'dsd-wb-safe', 'aria-hidden': 'true' },
          el('span', { className: 'dsd-wb-safe-v1' }), el('span', { className: 'dsd-wb-safe-v2' }),
          el('span', { className: 'dsd-wb-safe-h1' }), el('span', { className: 'dsd-wb-safe-h2' }),
        )
      : null,
    context.pick === null ? null : el('div', { className: 'dsd-wb-pick' },
      el('p', { className: 'dsd-wb-pick-line' }, '把画面上这段字改成：'),
      el('strong', { className: 'dsd-wb-pick-old' }, `「${context.pick.text}」`),
      el('input', {
        className: 'dsd-wb-pick-input', value: context.pickDraft, 'aria-label': '新文字',
        autoFocus: true,
        onChange: (event: Record<string, unknown>) => context.setPickDraft(String((event.target as { value?: string } | undefined)?.value ?? '')),
        onKeyDown: (event: Record<string, unknown>) => {
          if (event.key === 'Enter') context.commitPick()
          if (event.key === 'Escape') context.cancelPick()
        },
      }),
      el('div', { className: 'dsd-wb-pick-actions' },
        el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: context.cancelPick }, '取消'),
        el('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', onClick: context.commitPick }, '应用'),
      ),
    ),
  )
}

function fields(context: WbContentContext): unknown {
  const el = context.React.createElement
  const valueOf = (event: Record<string, unknown>): string => String((event.target as { value?: string } | undefined)?.value ?? '')
  const slide = (context.project?.deck.slides ?? []).find(item => item.id === context.selectedId)
  return el('div', { className: 'dsd-wb-inspector' },
    el('p', { className: 'dsd-wb-inspector-title' }, '本页字段'),
    el('label', { className: 'dsd-wb-field' }, el('span', null, '标题'),
      el('input', { value: context.titleDraft, 'aria-label': '页标题', onChange: (event: Record<string, unknown>) => context.setTitleDraft(valueOf(event)) })),
    el('label', { className: 'dsd-wb-field' }, el('span', null, '要点（每行一条）'),
      el('textarea', { value: context.bodyDraft, rows: 7, 'aria-label': '页内要点', onChange: (event: Record<string, unknown>) => context.setBodyDraft(valueOf(event)) })),
    el('label', { className: 'dsd-wb-field' }, el('span', null, '备注'),
      el('textarea', { value: context.notes, rows: 3, 'aria-label': '演讲备注', onChange: (event: Record<string, unknown>) => context.setNotes(valueOf(event)) })),
    el('div', { className: 'dsd-wb-field-row' },
      el('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', disabled: context.saving, onClick: context.save }, context.saving ? '保存中…' : '保存本页'),
      el('span', { className: 'dsd-wb-hint' }, '600ms 自动保存 · Ctrl/⌘+S 立即'),
    ),
    el('p', { className: 'dsd-wb-inspector-title' }, '版式'),
    ...layoutPicker(context, slide?.layout ?? ''),
    el('div', { className: 'dsd-wb-nav-row' },
      el('button', { type: 'button', className: 'dsd-mini-chip', onClick: () => context.onMove(Math.max(0, slideIndexOf(context.project, context.selectedId) - 1)) }, '上移'),
      el('button', { type: 'button', className: 'dsd-mini-chip', onClick: () => context.onMove(slideIndexOf(context.project, context.selectedId) + 1) }, '下移'),
    ),
  )
}

/**
 * 版式选择：按组铺中文名，引擎 id 放 title 提示。
 *
 * 清单来自 `shared/ppt-layouts`（与 dsh-ppt 原稿对齐）；
 * 不在清单里的现有版式额外补一个只读 chip，避免"当前页没有任何高亮"。
 */
function layoutPicker(context: WbContentContext, current: string): unknown[] {
  const el = context.React.createElement
  const known = LAYOUT_OPTIONS.some(option => option.id === current)
  const rows: unknown[] = LAYOUT_GROUPS.map(group => el('div', { className: 'dsd-wb-chips dsd-wb-layouts', key: group },
    el('span', { className: 'dsd-wb-layouts-group' }, group),
    ...LAYOUT_OPTIONS.filter(option => option.group === group).map(option => el('button', {
      key: option.id, type: 'button', className: 'dsd-mini-chip', title: option.id,
      'data-active': String(current === option.id), onClick: () => context.onLayout(option.id),
    }, option.label)),
  ))
  if (current === '' || known) return rows
  rows.unshift(el('div', { className: 'dsd-wb-chips', key: 'current' },
    el('span', { className: 'dsd-wb-layouts-group' }, '当前'),
    el('span', { className: 'dsd-mini-chip', 'data-active': 'true' }, current),
  ))
  return rows
}

function viewSwitch(context: WbContentContext): unknown {
  const el = context.React.createElement
  const options: Array<{ id: RefineView; label: string }> = [
    { id: 'render', label: '成品' }, { id: 'structure', label: '结构' }, { id: 'side', label: '并排' }, { id: 'safe', label: '安全区' },
  ]
  return el('div', { className: 'dsd-wb-views' },
    ...options.map(option => el('button', {
      key: option.id, type: 'button', className: 'dsd-mini-chip',
      'data-active': String(context.view === option.id), onClick: () => context.setView(option.id),
    }, option.label)),
  )
}

function refineDir(context: WbContentContext): unknown {
  const el = context.React.createElement
  return el('div', { className: 'dsd-wb-dir' },
    ...(context.project?.deck.slides ?? []).map((slide, index) => el('button', {
      key: slide.id, type: 'button', className: 'dsd-wb-dir-item',
      'data-active': String(slide.id === context.selectedId), onClick: () => context.select(slide.id),
    }, el('span', null, String(index + 1).padStart(2, '0')), el('span', null, slide.title || '未命名页'))),
  )
}

/**
 * 内容页签整体。
 *
 * @param context - 稿件、实时画面地址、草稿与全部改稿回调。
 */
export function contentPanel(context: WbContentContext): unknown {
  const el = context.React.createElement
  const slides = context.project?.deck.slides ?? []
  const index = slideIndexOf(context.project, context.selectedId)
  const slide = slides[index]
  const stage = context.refine
    ? el('div', { className: 'dsd-wb-refine' },
        viewSwitch(context),
        context.view === 'structure'
          ? structureView(context, slide)
          : context.view === 'side'
            ? el('div', { className: 'dsd-wb-split' }, stageFrame(context, slide, index, 'dsd-wb-stage-half'), structureView(context, slide))
            : stageFrame(context, slide, index, 'dsd-wb-stage-main'),
      )
    : stageFrame(context, slide, index, 'dsd-wb-stage-main')
  return el('div', { className: 'dsd-wb-content' },
    filmStrip(context),
    el('div', { className: 'dsd-wb-stage-row' },
      context.refine ? refineDir(context) : null,
      stage,
      fields(context),
    ),
  )
}

