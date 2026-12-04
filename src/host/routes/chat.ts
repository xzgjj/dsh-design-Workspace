/**
 * 对话路由：SSE 编码、文件导入与技能清单。
 *
 * 事件帧固定为 `data: <json>\n\n`；客户端只按 `type` 分派，不解析文本。
 */

import type { Hono } from 'hono'

import { API_PREFIX } from '../../shared/api-paths.js'
import { jsonOk,  readJsonBody } from '../http.js'
import { guardMethod } from './guard.js'
import { registerChatStream } from './chat-stream.js'
import { importFile } from '../services/imports.js'
import type { ChatService } from '../services/chat.js'

const BASE = `${API_PREFIX}/chat`

/**
 * 注册对话相关路由。
 *
 * @param app - Hono 实例。
 * @param service - 对话业务层。
 * @param dataDir - 导入文件落点。
 */
export function registerChatRoutes(app: Hono, service: ChatService, dataDir: string): void {
  app.post(`${BASE}/stream`, context => registerChatStream(context, service))
  guardMethod(app, `${BASE}/stream`, 'POST')

  app.post(`${BASE}/cancel`, async context => {
    const body = await readJsonBody(context.req.raw).catch(() => null)
    const threadId = typeof (body as { threadId?: unknown } | null)?.threadId === 'string' ? String((body as { threadId: string }).threadId) : ''
    return jsonOk({ canceled: service.cancel(threadId) })
  })
  guardMethod(app, `${BASE}/cancel`, 'POST')

  // 模型助手页读这一条：预设 id + 恰好四类工具 + 当前模型。
  app.get(`${API_PREFIX}/agent/info`, async () => jsonOk(service.agentInfo()))
  guardMethod(app, `${API_PREFIX}/agent/info`, 'GET, HEAD')

  app.get(`${BASE}/history`, async context => {
    const threadId = context.req.query('threadId') ?? ''
    return jsonOk(await service.history(threadId, context.req.query('limit')))
  })
  guardMethod(app, `${BASE}/history`, 'GET, HEAD')

  app.get(`${API_PREFIX}/skills`, async context => {
    const conversationId = context.req.query('conversation')
    const station = context.req.query('station')
    const options = {
      ...(conversationId === undefined || conversationId === '' ? {} : { conversationId }),
      ...(station === undefined || station === '' ? {} : { station }),
    }
    return jsonOk(await service.skills(options))
  })
  guardMethod(app, `${API_PREFIX}/skills`, 'GET, HEAD')

  app.post(`${API_PREFIX}/files/import`, async context => jsonOk(await importFile(dataDir, await readJsonBody(context.req.raw)), 201))
  guardMethod(app, `${API_PREFIX}/files/import`, 'POST')
}

