/**
 * 三工位的正文视图：网页（结构/设计/页面/素材/预览/交付）、卡片、文字 diff。
 *
 * 全部是纯渲染：入参是载荷与回调，改数据一律经 `onChange` 回给 `view.ts`。
 * 与 `view.ts` 分开是为了让"保存/生成/导出"的状态机不必和排版挤在一处。
 */

import type { CardSet, TextDoc, WebProject } from '../../shared/contract.js'
import { chooseSegment, diffParagraphs as diffText } from '../../shared/station-diff.js'
import type { ReactApi, Setter } from '../types.js'

function makeEl(React: ReactApi): (tag: string, props?: Record<string, unknown> | null, ...children: unknown[]) => unknown {
 return (tag, props, ...children) => React.createElement(tag, props ?? null, ...children)
}

function valueOf(event: Record<string, unknown>): string {
 return String((event.target as { value?: string } | undefined)?.value ?? '')
}

function outlineTitle(web: WebProject, pageId: string, fallback = '未命名'): string {
 return web.outline.find(item => item.pageId === pageId)?.title ?? fallback
}

function withPageTitle(web: WebProject, pageId: string, title: string): WebProject {
 return { ...web, outline: web.outline.map(item => (item.pageId === pageId ? { ...item, title } : item)) }
}

function withPageHtml(web: WebProject, pageId: string, html: string): WebProject {
 return { ...web, pages: web.pages.map(item => (item.id === pageId ? { ...item, html, status: html === '' ? 'empty' : 'draft' } : item)) }
}

function appendPage(web: WebProject): WebProject {
 const id = `p${web.pages.length + 1}`
 return { ...web, pages: [...web.pages, { id, html: '', status: 'empty', revision: 1 }], outline: [...web.outline, { pageId: id, title: '新页面', path: `${id}.html`, sections: [] }] }
}

/** 生成面板的输入与出口；与 `view.ts` 的 hook 返回值结构一致。 */
export interface PageGenView {
 title: string
 goal: string
 audience: string
 styleId: string
 busy: boolean
 degraded: string[]
 html: string | null
 canOpenPreview: boolean
 /** 预置样例（两套，来自共享常量）；只读，不参与生成。 */
 samples: readonly { id: string; name: string }[]
 setTitle: Setter<string>
 setGoal: Setter<string>
 setAudience: Setter<string>
 setStyleId: Setter<string>
 generate: () => Promise<void>
 previewNow: () => Promise<void>
 openPreviewNow: () => boolean
 openSample: (id: string) => boolean
 adopt: () => Promise<void>
 undoNow: () => Promise<void>
}

const STYLE_CHOICES = [{ id: 'editorial', label: '编辑排版' }, { id: 'swiss', label: '瑞士网格' }, { id: 'soft', label: '柔光' }] as const

function renderStyleChips(React: ReactApi, gen: PageGenView, el: ReturnType<typeof makeEl>): unknown[] {
 return STYLE_CHOICES.map(item => el('button', {
  key: item.id,
  type: 'button',
  className: `dsd-btn dsd-btn-quiet${gen.styleId === item.id ? ' is-active' : ''}`,
  onClick: () => gen.setStyleId(item.id),
 }, item.label))
}

function renderGenBar(React: ReactApi, gen: PageGenView, el: ReturnType<typeof makeEl>): unknown {
 return el('div', { className: 'dsd-station-row' },
  el('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', disabled: gen.busy, onClick: () => void gen.generate() }, gen.busy ? '生成中…' : '生成'),
  el('button', { type: 'button', className: 'dsd-btn', disabled: gen.busy, onClick: () => void gen.previewNow() }, '预览'),
  gen.canOpenPreview
   ? el('button', { type: 'button', className: 'dsd-btn', disabled: gen.busy, onClick: () => void gen.openPreviewNow() }, '在右侧批注')
   : null,
  el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', disabled: gen.busy, onClick: () => void gen.adopt() }, '采用（保存）'),
  el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', disabled: gen.busy, onClick: () => void gen.undoNow() }, '撤销'),
 )
}

function renderSampleChips(React: ReactApi, gen: PageGenView, el: ReturnType<typeof makeEl>): unknown {
 return el('div', { className: 'dsd-station-row dsd-sample-row' },
  el('span', { className: 'dsd-sample-label' }, '示例'),
  ...gen.samples.map(item => el('button', {
   key: item.id,
   type: 'button',
   className: 'dsd-btn dsd-btn-quiet',
   disabled: gen.busy || !gen.canOpenPreview,
   title: gen.canOpenPreview ? `打开示例：${item.name}` : '宿主未装 better-sidebar，无法在右侧打开',
   onClick: () => void gen.openSample(item.id),
  }, item.name)),
 )
}

export function renderGeneratePanel(React: ReactApi, gen: PageGenView): unknown {
 const el = makeEl(React)
 return el('section', { className: 'dsd-station-gen', 'aria-label': '生成' },
  el('div', { className: 'dsd-station-row' },
   el('input', { className: 'dsd-station-title', value: gen.title, placeholder: '页面标题', 'aria-label': '页面标题', onChange: (event: Record<string, unknown>) => gen.setTitle(valueOf(event)) }),
   el('input', { className: 'dsd-station-title', value: gen.goal, placeholder: '一句话 brief：想让读者看完做什么', 'aria-label': 'brief', onChange: (event: Record<string, unknown>) => gen.setGoal(valueOf(event)) }),
   el('input', { className: 'dsd-station-title', value: gen.audience, placeholder: '受众', 'aria-label': '受众', onChange: (event: Record<string, unknown>) => gen.setAudience(valueOf(event)) }),
  ),
  el('div', { className: 'dsd-station-row' }, ...renderStyleChips(React, gen, el)),
  renderSampleChips(React, gen, el),
  renderGenBar(React, gen, el),
  gen.degraded.length === 0 ? null : el('p', { className: 'dsd-state is-degraded', role: 'status' }, `降级：${gen.degraded.join(' · ')}`),
  gen.html === null ? null : el('iframe', { className: 'dsd-station-preview', title: '生成结果预览', sandbox: '', srcDoc: gen.html }),
 )
}

/** 工位标题与底部说明；按工位类型取不同文案。 */
export function stationTitle(kind: 'page' | 'card' | 'text'): string {
 if (kind === 'page') return '网页'
 return kind === 'card' ? '图文卡片' : '文字'
}

export function stationHint(kind: 'page' | 'card' | 'text'): string {
 if (kind === 'text') return '默认不建工程；只有「存为作品」才写入作品库。'
 return '自动保存 600ms；导出前会跑断链/alt 检查。'
}

function renderPageEditor(React: ReactApi, web: WebProject, pageId: string, onChange: (next: WebProject) => void): unknown {
 const el = makeEl(React)
 const page = web.pages.find(item => item.id === pageId)
 if (page === undefined) return el('p', { className: 'dsd-station-empty' }, '还没有页面')
 return el('div', { className: 'dsd-station-editor' },
  el('input', { className: 'dsd-station-title', value: outlineTitle(web, pageId, ''), 'aria-label': '页面标题',
   onChange: (event: Record<string, unknown>) => onChange(withPageTitle(web, pageId, valueOf(event))) }),
  el('textarea', { className: 'dsd-station-code', value: page.html, rows: 16, 'aria-label': '页面 HTML', placeholder: '<!doctype html>…',
   onChange: (event: Record<string, unknown>) => onChange(withPageHtml(web, pageId, valueOf(event))) }),
 )
}

const PAGE_TABS = ['结构', '设计', '页面', '素材', '预览', '交付'] as const

function renderStructureTab(React: ReactApi, web: WebProject, selected: string, onSelect: Setter<string>, onChange: (next: WebProject) => void): unknown {
 const el = makeEl(React)
 const addPage = (): void => {
  const next = appendPage(web)
  onChange(next)
  onSelect(next.pages[next.pages.length - 1]?.id ?? '')
 }
 return el('div', { className: 'dsd-station-split' },
  el('div', { className: 'dsd-station-list' },
   ...web.outline.map(item => el('button', { type: 'button', key: item.pageId, className: `dsd-station-item${item.pageId === selected ? ' is-active' : ''}`, onClick: () => onSelect(item.pageId) },
    item.pageId, ' · ', item.title, ' · ', item.sections.length, ' 节')),
   el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: addPage }, '加一页'),
  ),
  el('div', { className: 'dsd-station-editor' },
   el('p', { className: 'dsd-station-hint' }, '七步：brief → 结构 → 风格 → 生成 → 精修 → 预览 → 交付；brief 在首页或本页完成。'),
   el('p', { className: 'dsd-station-hint' }, `目标：${web.brief.goal ?? '未填写'} · 受众：${web.brief.audience ?? '未填写'}`),
  ),
 )
}

function renderDesignTab(React: ReactApi, web: WebProject, onChange: (next: WebProject) => void): unknown {
 const el = makeEl(React)
 const setToken = (name: string, value: string): void => onChange({ ...web, style: { ...web.style, tokens: { ...web.style.tokens, [name]: value } } })
 return el('div', { className: 'dsd-station-editor' },
  el('div', { className: 'dsd-station-row' },
   el('span', null, '风格'),
   el('input', { className: 'dsd-station-title', value: web.style.directionId, 'aria-label': '风格方向',
    onChange: (event: Record<string, unknown>) => onChange({ ...web, style: { ...web.style, directionId: valueOf(event) } }) }),
  ),
  ...Object.entries(web.style.tokens).map(([name, value]) => el('div', { className: 'dsd-station-row', key: name },
   el('span', null, name),
   el('input', { className: 'dsd-station-title', value, 'aria-label': `设计令牌 ${name}`, onChange: (event: Record<string, unknown>) => setToken(name, valueOf(event)) }),
  )),
 )
}

function renderAssetsTab(React: ReactApi, web: WebProject, onChange: (next: WebProject) => void): unknown {
 const el = makeEl(React)
 const addAsset = (): void => {
  const id = `a${web.assets.length + 1}`
  onChange({ ...web, assets: [...web.assets, { id, kind: 'image', path: '', alt: '', usedBy: [] }] })
 }
 return el('div', { className: 'dsd-station-editor' },
  ...web.assets.map(asset => el('div', { className: 'dsd-station-row', key: asset.id },
   el('span', null, `${asset.id} · ${asset.kind}`),
   el('input', { className: 'dsd-station-title', value: asset.path, placeholder: '本地路径', 'aria-label': '素材路径',
    onChange: (event: Record<string, unknown>) => onChange({ ...web, assets: web.assets.map(item => item.id === asset.id ? { ...item, path: valueOf(event) } : item) }) }),
   el('input', { className: 'dsd-station-title', value: asset.alt ?? '', placeholder: 'alt 文本', 'aria-label': '素材 alt',
    onChange: (event: Record<string, unknown>) => onChange({ ...web, assets: web.assets.map(item => item.id === asset.id ? { ...item, alt: valueOf(event) } : item) }) }),
  )),
  el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: addAsset }, '登记素材'),
 )
}

function renderPreviewTab(React: ReactApi, web: WebProject, selected: string, onSelect: Setter<string>): unknown {
 const el = makeEl(React)
 const [width, setWidth] = React.useState<number>(1024)
 const active = web.pages.find(page => page.id === selected) ?? web.pages[0]
 return el('div', { className: 'dsd-station-editor' },
  el('div', { className: 'dsd-station-row' },
   ...web.pages.map(page => el('button', { type: 'button', key: page.id, className: `dsd-btn dsd-btn-quiet${page.id === selected ? ' is-active' : ''}`, onClick: () => onSelect(page.id) }, page.id)),
   ...[1440, 1024, 768, 390].map(value => el('button', { type: 'button', key: value, className: `dsd-btn dsd-btn-quiet${value === width ? ' is-active' : ''}`, onClick: () => setWidth(value) }, String(value))),
  ),
  el('iframe', { className: 'dsd-station-preview', title: '网页预览', sandbox: 'allow-scripts', width: `${width}px`, srcDoc: active?.html ?? '' }),
 )
}

function renderDeliveryTab(React: ReactApi, web: WebProject): unknown {
 const el = makeEl(React)
 const empty = web.pages.filter(page => page.status === 'empty').length
 const missingAlt = web.assets.filter(asset => (asset.alt ?? '') === '').length
 return el('div', { className: 'dsd-station-editor' },
  el('p', { className: 'dsd-station-hint' }, `交付前置：空页面 ${empty}、缺 alt ${missingAlt}。`),
  el('p', { className: 'dsd-station-hint' }, '输出 HTML / ZIP / PDF；无 LibreOffice 时 PDF 降级，HTML 与 ZIP 不受影响。'),
 )
}

/** 六个页签的分派；每个分支只调一个纯渲染函数。 */
function renderTabContent(React: ReactApi, tab: string, web: WebProject, selected: string, onSelect: Setter<string>, onChange: (next: WebProject) => void): unknown {
 if (tab === '设计') return renderDesignTab(React, web, onChange)
 if (tab === '素材') return renderAssetsTab(React, web, onChange)
 if (tab === '预览') return renderPreviewTab(React, web, selected, onSelect)
 if (tab === '交付') return renderDeliveryTab(React, web)
 if (tab === '页面') return renderPageEditor(React, web, web.pages.find(page => page.id === selected)?.id ?? '', onChange)
 return renderStructureTab(React, web, selected, onSelect, onChange)
}

export function renderPageView(React: ReactApi, web: WebProject, selected: string, onSelect: Setter<string>, onChange: (next: WebProject) => void): unknown {
 const el = makeEl(React)
 const [tab, setTab] = React.useState<string>('结构')
 return el('div', { className: 'dsd-station-editor' },
  el('div', { className: 'dsd-station-row' },
   ...PAGE_TABS.map(name => el('button', { type: 'button', key: name, className: `dsd-btn dsd-btn-quiet${name === tab ? ' is-active' : ''}`, onClick: () => setTab(name) }, name)),
  ),
  renderTabContent(React, tab, web, selected, onSelect, onChange),
 )
}

function updateCard(cards: CardSet, id: string, patch: Partial<CardSet['cards'][number]>, onChange: (next: CardSet) => void): void {
 onChange({ ...cards, cards: cards.cards.map(item => (item.id === id ? { ...item, ...patch } : item)) })
}

function cardRow(React: ReactApi, card: CardSet['cards'][number], onUpdate: (patch: Partial<CardSet['cards'][number]>) => void): unknown {
 const el = makeEl(React)
 return el('div', { className: 'dsd-station-card', key: card.id },
  el('input', { className: 'dsd-station-title', value: card.title, 'aria-label': '卡片标题', onChange: (event: Record<string, unknown>) => onUpdate({ title: valueOf(event) }) }),
  el('textarea', { className: 'dsd-station-body', value: card.body, rows: 3, maxLength: 120, 'aria-label': '卡片正文', onChange: (event: Record<string, unknown>) => onUpdate({ body: valueOf(event) }) }),
 )
}

export function renderCardView(React: ReactApi, cards: CardSet, onChange: (next: CardSet) => void): unknown {
 const el = makeEl(React)
 const addCard = (): void => onChange({ ...cards, cards: [...cards.cards, { id: `c${cards.cards.length + 1}`, title: '新卡片', body: '', status: 'draft' }] })
 return el('div', { className: 'dsd-station-editor' },
  el('div', { className: 'dsd-station-row' },
   el('span', null, '画幅'),
   el('select', { className: 'dsd-station-select', value: cards.aspect,
    onChange: (event: Record<string, unknown>) => onChange({ ...cards, aspect: valueOf(event) as CardSet['aspect'] }) },
   el('option', { value: '3:4' }, '3:4 · 小红书'), el('option', { value: '1:1' }, '1:1 · 分享卡'), el('option', { value: '21:9' }, '21:9 · 公众号头图')),
   el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: addCard }, '加一张'),
  ),
  ...cards.cards.map(card => cardRow(React, card, patch => updateCard(cards, card.id, patch, onChange))),
 )
}

function segmentRow(
 React: ReactApi,
 segment: TextDoc['segments'][number],
 onChoose: (side: 'before' | 'after') => void,
): unknown {
 const el = makeEl(React)
 const primary = segment.kind === 'delete' ? 'before' : 'after'
 const secondary = primary === 'after' ? 'before' : 'after'
 return el('div', { className: `dsd-seg is-${segment.kind}`, key: segment.id },
  el('p', null,
   segment.kind === 'add' ? '' : segment.before,
   segment.kind === 'replace' ? el('span', { className: 'dsd-seg-arrow' }, ' → ') : null,
   segment.kind === 'keep' ? '' : segment.after),
  segment.kind === 'keep' ? null : el('span', { className: 'dsd-seg-actions' },
   el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: () => onChoose(primary) }, primary === 'after' ? '采用' : '删除'),
   el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: () => onChoose(secondary) }, secondary === 'after' ? '采用' : '还原')),
 )
}

function renderTextDiff(
 React: ReactApi,
 segments: TextDoc['segments'],
 text: TextDoc,
 onChange: (next: TextDoc) => void,
): unknown {
 if (segments.length === 0) return null
 return React.createElement('div', { className: 'dsd-station-diff' },
  ...segments.map(segment => segmentRow(React, segment, side => onChange(chooseSegment(text, segment, side))))
 )
}

export function renderTextView(React: ReactApi, text: TextDoc, onChange: (next: TextDoc) => void): unknown {
 const el = makeEl(React)
 return el('div', { className: 'dsd-station-text' },
  el('textarea', { className: 'dsd-station-body', value: text.source, rows: 12, 'aria-label': '原文',
   onChange: (event: Record<string, unknown>) => onChange({ ...text, source: valueOf(event) }) }),
  el('textarea', { className: 'dsd-station-body', value: text.rewritten, rows: 12, 'aria-label': '改写',
   onChange: (event: Record<string, unknown>) => {
    const value = valueOf(event)
    onChange({ ...text, rewritten: value, segments: diffText(text.source, value) })
   } }),
  el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: () => onChange({ ...text, segments: diffText(text.source, text.rewritten) }) }, '重新对比'),
  renderTextDiff(React, text.segments, text, onChange),
  el('p', { className: 'dsd-station-hint' }, `原文 ${text.source.length} / 20000 字 · 段落级 diff`),
 )
}
