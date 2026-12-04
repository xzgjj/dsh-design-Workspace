/**
 * 设计域对话工具的公共脚手架（page tools 与 card tools 共用）。
 *
 * 只包三件事：工具定义的形状、结果的 JSON 化、错误的统一出口。
 * 业务差异（参数 schema、执行体）留在各自文件，避免"一个工厂吞掉所有工具"。
 */

import { DesDesignError } from '../errors.js'

/** 只暴露注册口，避免依赖 vendor 的完整工具类型。 */
export interface AgentToolContext {
  tools?: { register(definition: AgentToolDefinition): unknown }
}

export interface AgentToolDefinition {
  name: string
  description: string
  parameters: Record<string, unknown>
  output: {
    schema: Record<string, unknown>
    render(args: unknown, value: unknown): Array<{ type: 'text'; text: string }>
  }
  execute(args: unknown, exec: { signal?: AbortSignal }): Promise<string>
}

function jsonOf(value: unknown): string {
  return JSON.stringify(value)
}

/** 业务错误保留码与 message；其它异常统一 INTERNAL，不把栈抛给模型。 */
function errorOf(caught: unknown): string {
  if (caught instanceof DesDesignError) return jsonOf({ error: caught.code, message: caught.message })
  return jsonOf({ error: 'INTERNAL', message: caught instanceof Error ? caught.message : String(caught) })
}

/** 造一个"参数 JSON 进、结果 JSON 出"的工具定义。 */
export function definitionOf(
  name: string,
  description: string,
  parameters: Record<string, unknown>,
  execute: (args: Record<string, unknown>) => Promise<unknown>,
): AgentToolDefinition {
  return {
    name,
    description,
    parameters,
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: String(value) }] },
    async execute(args) {
      return await execute(args as Record<string, unknown>).then(jsonOf, errorOf)
    },
  }
}
