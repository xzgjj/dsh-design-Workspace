/**
 * 过程行投影（agent activity projection）。
 *
 * 宿主把一个回合拆成 turn / step / context / thinking / tool 事件；这里把它们
 * 折成界面可渲染的固定行。规则与 DeepSeek Harness 的 step summary 一致：
 *
 * 1. 上下文注入按批替换（同一回合不出现两组注入行）；
 * 2. 思考按 `turn-step-index` 归块，增量合并，单块限长；
 * 3. 工具行先建后补：call 建行，result 回填状态与输出；
 * 4. 回合结束把所有 running 行落为 done，避免留下半开状态。
 *
 * 纯函数、无 React、无 I/O，便于单测；行数上限 40，思考上限 2400 字。
 */

import type { ActivityView, ContextView, RunEventView, TraceView, TurnView } from '../../shared/chat-view.js'

/** 一个回合最多保留的过程行。 */
export const ACTIVITY_LIMIT = 40
/** 单块思考最多保留的字符。 */
export const THINKING_LIMIT = 2400
/** 工具参数摘要的字符上限。 */
export const SUMMARY_LIMIT = 120
/** 展开载荷的字符上限。 */
export const PAYLOAD_LIMIT = 1200
/** 运行中思考尾部的字符上限。 */
export const TAIL_LIMIT = 180

/** 工具名 → 短动作标签；未收录的用原名，不假装认识。 */
const TOOL_LABELS: Readonly<Record<string, string>> = {
  terminal: '运行命令',
  bash: '运行命令',
  shell: '运行命令',
  pwsh: '运行命令',
  cmd: '运行命令',
  read: '读取文件',
  read_file: '读取文件',
  write: '写入文件',
  write_file: '写入文件',
  edit: '修改文件',
  str_replace_editor: '修改文件',
  apply_patch: '应用补丁',
  glob: '查找文件',
  grep: '搜索代码',
  web_search: '联网搜索',
  rea_web_search: '联网搜索',
  web_fetch: '抓取网页',
  rea_web_fetch: '抓取网页',
  skill: '加载技能',
  skills: '加载技能',
  tool_skill: '加载技能',
  load_skill: '加载技能',
  design_skill: '加载技能',
  ask_user_question: '向你确认',
  todo_write: '更新计划',
  plan: '更新计划',
  goal: '更新目标',
  subagent: '子代理',
  job: '后台任务',
  multi_edit: '修改文件',
  edit_file: '修改文件',
  list_dir: '列出目录',
}

/** `ppt_*` 家族统一成"幻灯片"动作，细节由参数摘要承担。 */
function pptLabel(name: string): string | null {
  if (!name.startsWith('ppt_')) return null
  if (name === 'ppt_render') return '渲染文档'
  if (name === 'ppt_create') return '生成幻灯片'
  if (name === 'ppt_edit' || name === 'ppt_undo') return '编辑幻灯片'
  if (name === 'ppt_check') return '检查版式'
  return '幻灯片'
}

/**
 * 工具行的动作标签。
 *
 * @param name - 线缆工具名（模型看到的名字）。
 * @returns 中文短标签；未知工具返回原名。
 */
export function toolLabel(name: string): string {
  return pptLabel(name) ?? TOOL_LABELS[name] ?? name
}

/** 参数里优先展示的键，按优先级取第一个非空值。 */
const SUMMARY_KEYS: readonly string[] = [
  'description',
  'command',
  'query',
  'question',
  'path',
  'file_path',
  'pattern',
  'url',
  'title',
  'name',
  'skill',
  'prompt',
  'text',
]

function parseArgs(raw: string): Record<string, unknown> | null {
  if (raw.trim() === '') return null
  try {
    const value: unknown = JSON.parse(raw)
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

/**
 * 把工具参数压成一行。
 *
 * 合法 JSON 对象按优先级取字段；解析失败就退回原文。结果永远是单行，
 * 超出上限截断并加省略号。
 */
export function toolSummary(rawArgs: string): string {
  const args = parseArgs(rawArgs)
  if (args === null) return oneLine(rawArgs, SUMMARY_LIMIT)
  for (const key of SUMMARY_KEYS) {
    const value = args[key]
    if (typeof value === 'string' && value.trim() !== '') return oneLine(value, SUMMARY_LIMIT)
  }
  const first = Object.values(args).find(value => typeof value === 'string' && value.trim() !== '')
  return typeof first === 'string' ? oneLine(first, SUMMARY_LIMIT) : ''
}

/** 单行化 + 截断；不做 HTML 转义，渲染层用文本节点。 */
export function oneLine(text: string, limit: number): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length <= limit ? flat : `${flat.slice(0, limit)}…`
}

/** 展开载荷：保留换行、限长，避免把 10 KB JSON 塞进 DOM。 */
export function payload(text: string): string {
  if (text.length <= PAYLOAD_LIMIT) return text
  return `${text.slice(0, PAYLOAD_LIMIT)}…`
}

/** 运行中思考的尾部；结算后用首部。 */
export function thinkingTail(text: string, limit = TAIL_LIMIT): string {
  const flat = oneLine(text, Number.MAX_SAFE_INTEGER)
  return flat.length <= limit ? flat : `…${flat.slice(flat.length - limit)}`
}

/** 结算后思考的首部。 */
export function thinkingHead(text: string, limit = TAIL_LIMIT): string {
  return oneLine(text, limit)
}

function bound(items: ActivityView[]): ActivityView[] {
  return items.length <= ACTIVITY_LIMIT ? items : items.slice(items.length - ACTIVITY_LIMIT)
}

function boundThinking(text: string): string {
  return text.length <= THINKING_LIMIT ? text : `${text.slice(0, THINKING_LIMIT)}…`
}

/** 上下文注入按批替换：同一回合只留最新一组。 */
function applyContext(items: ActivityView[], event: Extract<RunEventView, { type: 'context' }>): ActivityView[] {
  const rows: ActivityView[] = event.items.map((item: ContextView) => ({
    id: `context-${item.id}`,
    kind: 'context',
    label: '上下文注入',
    text: item.detail === null || item.detail === '' ? item.label : `${item.label} · ${item.detail}`,
    at: event.at,
    state: 'done',
  }))
  return bound([...items.filter(item => item.kind !== 'context'), ...rows])
}

/** 思考块按 `turn-step-index` 归并，增量续写并限长。 */
function applyThinking(items: ActivityView[], event: Extract<RunEventView, { type: 'thinking' }>): ActivityView[] {
  const id = `thinking-${event.turn}-${event.step}-${event.index}`
  const existing = items.find(item => item.id === id)
  if (existing !== undefined) {
    return items.map(item => (item.id === id
      ? { ...item, text: boundThinking(item.text + event.text), at: event.at, state: 'running' }
      : item))
  }
  return bound([
    ...items,
    { id, kind: 'thinking', label: '思考', text: boundThinking(event.text), at: event.at, state: 'running' },
  ])
}

/** 工具调用：先建 running 行，参数摘要与展开载荷分开存。 */
function openTool(items: ActivityView[], event: Extract<RunEventView, { type: 'tool' }>): ActivityView[] {
  return bound([
    ...items,
    {
      id: `tool-${event.callId}`,
      kind: 'tool',
      label: toolLabel(event.name),
      text: toolSummary(event.args),
      name: event.name,
      detail: payload(event.args),
      at: event.at,
      state: 'running',
    },
  ])
}

/** 工具结果：有行就回填，没行（重放/丢帧）就补一条完整行。 */
function closeTool(items: ActivityView[], event: Extract<RunEventView, { type: 'tool' }>): ActivityView[] {
  const id = `tool-${event.callId}`
  const existing = items.find(item => item.id === id)
  const result = event.result ?? ''
  const ok = event.ok
  const state = ok === false ? 'failed' : 'done'
  if (existing === undefined) {
    return bound([
      ...items,
      {
        id,
        kind: 'tool',
        label: toolLabel(event.name),
        text: oneLine(result, SUMMARY_LIMIT),
        name: event.name,
        output: payload(result),
        at: event.at,
        state,
      },
    ])
  }
  return items.map(item => (item.id === id
    ? {
        ...item,
        // 失败行把摘要换成错误标题，避免"看起来成功了"。
        text: ok === false ? oneLine(result, SUMMARY_LIMIT) : item.text,
        output: payload(result),
        at: event.at,
        state,
      }
    : item))
}

/**
 * 把一条运行事件折进过程行。
 *
 * @param items - 当前行。
 * @param event - SSE `run` 帧。
 * @returns 新数组；入参不被修改。
 */
export function applyActivity(items: ActivityView[], event: RunEventView): ActivityView[] {
  switch (event.type) {
    case 'context':
      return applyContext(items, event)
    case 'thinking':
      return applyThinking(items, event)
    case 'turn':
      return event.phase === 'end' ? settleActivity(items) : items
    case 'tool':
      return event.phase === 'call' ? openTool(items, event) : closeTool(items, event)
    default:
      return items
  }
}

/** 回合收口：running → done。 */
export function settleActivity(items: ActivityView[]): ActivityView[] {
  return items.map(item => (item.state === 'running' ? { ...item, state: 'done' } : item))
}

/** 把当前流式行合进历史回合（刷新前的前端快照，不落库）。 */
export function mergeLive(items: ActivityView[], live: ActivityView[]): ActivityView[] {
  const byId = new Map(items.map(item => [item.id, item]))
  for (const row of live) {
    const existing = byId.get(row.id)
    byId.set(row.id, existing === undefined ? row : { ...existing, ...row })
  }
  return bound([...byId.values()])
}

/**
 * 历史回合 → 过程行（宿主没给 `activity` 时的兜底）。
 *
 * 上下文与工具轨迹能重建大部分过程，但思考无法恢复——这是宿主的存储边界，
 * 界面不编造。
 */
export function activityFromTurn(turn: TurnView): ActivityView[] {
  const rows: ActivityView[] = []
  for (const item of turn.context) {
    rows.push({
      id: `context-${item.id}`,
      kind: 'context',
      label: '上下文注入',
      text: item.detail === null || item.detail === '' ? item.label : `${item.label} · ${item.detail}`,
      at: turn.at,
      state: 'done',
    })
  }
  for (const tool of turn.trace) {
    rows.push({
      id: `tool-${tool.callId}`,
      kind: 'tool',
      label: toolLabel(tool.name),
      text: tool.ok === false ? oneLine(tool.result ?? '', SUMMARY_LIMIT) : toolSummary(tool.args),
      name: tool.name,
      detail: payload(tool.args),
      output: tool.result === null ? undefined : payload(tool.result),
      at: turn.at,
      state: tool.ok === false ? 'failed' : 'done',
    })
  }
  return rows
}

/** 一回合最终要渲染的行：优先落库行，缺失时才用轨迹兜底。 */
export function turnActivity(turn: TurnView): ActivityView[] {
  return turn.activity.length > 0 ? turn.activity : activityFromTurn(turn)
}

/** 工具轨迹（轨迹页用）。 */
export function traceCount(turn: TurnView): number {
  return turn.trace.length
}

/** 判断一回合是否还有运行中的行。 */
export function hasRunning(items: ActivityView[]): boolean {
  return items.some(item => item.state === 'running')
}

/** 统计一组行的类别数量（动作组标题用）。 */
export function countKinds(items: ActivityView[]): { context: number; thinking: number; tool: number } {
  const counts = { context: 0, thinking: 0, tool: 0 }
  for (const item of items) counts[item.kind] += 1
  return counts
}
