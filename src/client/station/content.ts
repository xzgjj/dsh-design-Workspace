/**
 * 卡片/文字工位的正文视图与工位文案。
 *
 * 网页工位（P28）没有客户端编辑器：页面只由模型工具写盘，右侧浏览器预览；
 * 因此这里不再保留页面结构/设计/素材/预览/交付六页签的死代码。
 */

import type { CardSet, TextDoc } from '../../shared/contract.js'
import { chooseSegment, diffParagraphs as diffText } from '../../shared/station-diff.js'
import type { ReactApi } from '../types.js'

function makeEl(React: ReactApi): (tag: string, props?: Record<string, unknown> | null, ...children: unknown[]) => unknown {
 return (tag, props, ...children) => React.createElement(tag, props ?? null, ...children)
}

function valueOf(event: Record<string, unknown>): string {
 return String((event.target as { value?: string } | undefined)?.value ?? '')
}

/** 工位标题与底部说明；按工位类型取不同文案。 */
export function stationTitle(kind: 'page' | 'card' | 'text'): string {
 if (kind === 'page') return '网页'
 return kind === 'card' ? '图文卡片' : '文字'
}

export function stationHint(kind: 'page' | 'card' | 'text'): string {
 if (kind === 'text') return '默认不建工程；只有「存为作品」才写入作品库。'
 if (kind === 'page') return '页面在右侧浏览器预览；在对话里让助手修改，revision 变化会自动刷新。'
 return '自动保存 600ms；导出前会跑断链/alt 检查。'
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
   el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: () => onChoose(secondary) }, secondary === 'after' ? '采用' : '还原'),
  )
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
