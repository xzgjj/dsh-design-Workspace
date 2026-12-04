/**
 * 工具结果 → 新建工程（P33）。
 *
 * 对话里模型建稿的唯一可信信号是工具返回的 `projectId`：正文里说"已经建好"
 * 不算数，界面也不会因为一段文字跳页。这里只做一条极小的解析，
 * 不引入通用 JSON 遍历 —— 工具输出是我们自己的形状，认两个字段就够。
 */

import type { ProjectKind } from './contract.js'

const ID = /"projectId"\s*:\s*"(des-[a-z0-9]{6,32})"/u
const KIND = /"kind"\s*:\s*"(ppt|page|card|text)"/u

export interface ToolProject {
  id: string
  kind: ProjectKind
}

/**
 * 从一条工具输出里取新建工程。
 *
 * @param name - 工具名；只有工程类工具才看，避免把别处的 id 当成作品。
 * @param output - 工具返回的 JSON 字符串。
 */
export function projectFromTool(name: string | undefined, output: string | undefined): ToolProject | null {
  if (name === undefined || output === undefined) return null
  if (!name.startsWith('ppt_') && !name.startsWith('web_page_')) return null
  const id = ID.exec(output)?.[1]
  const kind = KIND.exec(output)?.[1] as ProjectKind | undefined
  if (id === undefined || kind === undefined) return null
  return { id, kind }
}
