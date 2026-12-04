/**
 * 三工位载荷的形状校验（纯函数，无 I/O）。
 *
 * 契约版本仍是 1：`payload` 是可选扩展，旧工程按"只有 deck"读取，
 * 不为三工位硬升版本而破坏已有客户端。
 */

import type { CardSet, StationPayload, TextDoc, WebProject } from './contract.js'
import { isRecord } from './guards.js'
import { isPayloadKind, type PayloadKind } from './station-kind.js'

const ASPECTS = ['3:4', '4:5', '1:1', '21:9', '9:16'] as const
const PAGE_HTML_LIMIT = 2 * 1024 * 1024
const TEXT_LIMIT = 20_000
const CARD_BODY_LIMIT = 120

export type StationIssue = { code: 'BAD_REQUEST'; message: string }
export type StationResult = { ok: true; payload: StationPayload } | { ok: false; issue: StationIssue }

function issue(message: string): StationResult {
 return { ok: false, issue: { code: 'BAD_REQUEST', message } }
}

function text(value: unknown, field: string): string {
 if (typeof value !== 'string') throw new Error(`${field} 必须是字符串`)
 return value
}

function array(value: unknown, field: string, limit: number): unknown[] {
 if (!Array.isArray(value)) throw new Error(`${field} 必须是数组`)
 if (value.length > limit) throw new Error(`${field} 最多 ${limit} 项`)
 return value
}

function checkBrief(raw: unknown): WebProject['brief'] {
 if (!isRecord(raw)) throw new Error('page.brief 必须是对象')
 const title = text(raw.title, 'brief.title').trim()
 if (title === '') throw new Error('brief.title 不能为空')
 return {
  title,
  audience: typeof raw.audience === 'string' ? raw.audience : undefined,
  goal: typeof raw.goal === 'string' ? raw.goal : undefined,
 }
}

function checkOutline(raw: unknown): WebProject['outline'] {
 return array(raw, 'outline', 50).map((item, index) => {
  if (!isRecord(item)) throw new Error(`outline 第 ${index + 1} 项不是对象`)
  return {
   pageId: text(item.pageId, 'pageId'), title: text(item.title, 'title'), path: text(item.path, 'path'),
   sections: array(item.sections, 'sections', 20).map(value => text(value, 'section')),
  }
 })
}

function checkPages(raw: unknown): WebProject['pages'] {
 return array(raw, 'pages', 50).map((item, index) => {
  if (!isRecord(item)) throw new Error(`pages 第 ${index + 1} 项不是对象`)
  const html = text(item.html, 'html')
  if (html.length > PAGE_HTML_LIMIT) throw new Error('单页 HTML 超过 2MB')
  if (!['empty', 'draft', 'ready', 'error'].includes(String(item.status))) throw new Error('页面 status 非法')
  if (!Number.isInteger(item.revision)) throw new Error('页面 revision 必须是整数')
  return { id: text(item.id, 'id'), html, status: item.status as WebProject['pages'][number]['status'], revision: item.revision as number }
 })
}

function checkAssets(raw: unknown): WebProject['assets'] {
 return array(raw ?? [], 'assets', 200).map((item, index) => {
  if (!isRecord(item)) throw new Error(`assets 第 ${index + 1} 项不是对象`)
  return {
   id: text(item.id, 'id'), kind: item.kind as 'image' | 'icon' | 'font', path: text(item.path, 'path'),
   alt: typeof item.alt === 'string' ? item.alt : undefined,
   usedBy: array(item.usedBy ?? [], 'usedBy', 100).map(value => text(value, 'usedBy')),
  }
 })
}

function checkPage(raw: Record<string, unknown>): StationPayload {
 if (!['landing', 'doc', 'portfolio', 'campaign'].includes(String(raw.kind))) throw new Error('page.kind 只支持 landing/doc/portfolio/campaign')
 if (!isRecord(raw.style)) throw new Error('page.style 必须是对象')
 const web: WebProject = {
  kind: raw.kind as WebProject['kind'],
  brief: checkBrief(raw.brief),
  outline: checkOutline(raw.outline),
  style: {
   directionId: text(raw.style.directionId, 'directionId'),
   tokens: isRecord(raw.style.tokens) ? raw.style.tokens as Record<string, string> : {},
   components: isRecord(raw.style.components) ? raw.style.components as Record<string, string> : {},
  },
  pages: checkPages(raw.pages),
  assets: checkAssets(raw.assets),
 }
 return { kind: 'page', web }
}
function checkCard(raw: Record<string, unknown>): StationPayload {
 if (!ASPECTS.includes(raw.aspect as (typeof ASPECTS)[number])) throw new Error('卡片画幅只支持 3:4 / 4:5 / 1:1 / 21:9 / 9:16')
 const cards = array(raw.cards, 'cards', 60).map((item, index) => {
  if (!isRecord(item)) throw new Error(`cards 第 ${index + 1} 项不是对象`)
  const body = text(item.body, 'body')
  if (body.length > CARD_BODY_LIMIT) throw new Error(`第 ${index + 1} 张正文超过 ${CARD_BODY_LIMIT} 字`)
  if (!['draft', 'ready', 'failed'].includes(String(item.status))) throw new Error('卡片 status 非法')
  return { id: text(item.id, 'id'), title: text(item.title, 'title'), body, image: typeof item.image === 'string' ? item.image : undefined, status: item.status as CardSet['cards'][number]['status'] }
 })
 return { kind: 'card', cards: { aspect: raw.aspect as CardSet['aspect'], groupId: text(raw.groupId, 'groupId'), cards } }
}

function checkText(raw: Record<string, unknown>): StationPayload {
 const source = text(raw.source, 'source')
 const rewritten = text(raw.rewritten, 'rewritten')
 if (source.length > TEXT_LIMIT) throw new Error(`原文最多 ${TEXT_LIMIT} 字，请分段`)
 const segments = array(raw.segments ?? [], 'segments', 300).map((item, index) => {
  if (!isRecord(item)) throw new Error(`segments 第 ${index + 1} 项不是对象`)
  if (!['keep', 'replace', 'delete', 'add'].includes(String(item.kind))) throw new Error('segment kind 非法')
  return { id: text(item.id, 'id'), kind: item.kind as TextDoc['segments'][number]['kind'], before: text(item.before, 'before'), after: text(item.after, 'after') }
 })
 return { kind: 'text', text: { source, rewritten, segments } }
}

/**
 * 校验载荷。
 *
 * @param kind - 工程类型，必须与载荷 kind 一致。
 * @param raw - HTTP body 里的 `payload`。
 */
export function validateStationPayload(kind: string, raw: unknown): StationResult {
 if (!isRecord(raw)) return issue('payload 必须是对象')
 if (!isPayloadKind(raw.kind)) return issue('payload.kind 只支持 page/card/text')
 try {
  const payload = CHECKS[raw.kind](raw)
  if (payload.kind !== kind) return issue(`payload.kind (${payload.kind}) 与工程类型 (${kind}) 不一致`)
  return { ok: true, payload }
 } catch (error) {
  return issue(error instanceof Error ? error.message : String(error))
 }
}

/** 每种载荷一个校验器；新增工位只加一行，不再改 if 链。 */
const CHECKS: Record<PayloadKind, (raw: Record<string, unknown>) => StationPayload> = {
 page: raw => checkPage(raw.web as Record<string, unknown>),
 card: raw => checkCard(raw.cards as Record<string, unknown>),
 text: raw => checkText(raw.text as Record<string, unknown>),
}

/** 新工程的空载荷；文字工位默认不建工程，只有显式保存才调用。 */
export function emptyPayload(kind: PayloadKind, title: string): StationPayload {
 return BUILDERS[kind](title)
}

const BUILDERS: Record<PayloadKind, (title: string) => StationPayload> = {
 page: title => {
  const web: WebProject = {
   kind: 'landing',
   brief: { title },
   outline: [{ pageId: 'p1', title, path: 'index.html', sections: [] }],
   style: { directionId: 'plain', tokens: {}, components: {} },
   pages: [{ id: 'p1', html: '', status: 'empty', revision: 1 }],
   assets: [],
  }
  return { kind: 'page', web }
 },
 card: title => ({ kind: 'card', cards: { aspect: '3:4', groupId: 'g1', cards: [{ id: 'c1', title, body: '', status: 'draft' }] } }),
 text: () => ({ kind: 'text', text: { source: '', rewritten: '', segments: [] } }),
}
