/**
 * Chinese summaries for the REA tools the workbench shows.
 *
 * Tool descriptions come from the MCP server in English. The catalog shows a
 * curated Chinese summary for tools we have translated and falls back to the
 * server text (which is still useful) for the long tail.
 */

const TOOL_ZH: Readonly<Record<string, string>> = {
  open_binary: '打开目标文件或分析数据库，绑定分析引擎，并保留已有证据。',
  binary_session: '查看当前目标、引擎能力、分析状态与证据，不会启动新的分析。',
  close_binary: '释放当前引擎与资源，保留已收集的证据和未解决的问题。',
  get_evidence_bundle: '导出已保留的证据与待解决问题，可用于复核结论。',
  discover_tools: '按需发现并加载更多 REA 工具（冷目录下的扩展工具）。',
  analyze_function: '分析指定函数的控制流、调用关系与关键路径。',
  decompile_function: '把指定函数或地址反编译为伪代码。',
  decompile: '把指定函数或地址反编译为伪代码。',
  search_strings: '在目标中搜索字符串、符号或字节模式。',
  strings: '提取目标中的字符串及其位置。',
  imports: '列出导入表与依赖库。',
  exports: '列出导出表与公开符号。',
  xrefs: '查询符号或地址的交叉引用。',
  sections: '列出节区、内存布局与保护属性。',
  functions: '列出识别到的函数及其地址。',
}

/**
 * Chinese summary for a tool.
 *
 * @param name - MCP tool name (without the `mcp__rea__` prefix).
 * @param fallback - server-provided summary, used when no translation exists.
 * @returns the summary to display.
 */
export function toolSummary(name: string, fallback: string): string {
  return TOOL_ZH[name] ?? fallback
}

/** Whether a Chinese summary exists for this tool. */
export function hasChineseSummary(name: string): boolean {
  return TOOL_ZH[name] !== undefined
}
