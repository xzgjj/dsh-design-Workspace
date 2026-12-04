/**
 * 假 Harness（fake Harness）接口模型。
 *
 * 端到端测试不启动真实模型，而是实现上游 `AgentFactoryLike` / `AgentLike` 的最小契约：
 * 收到 `followup` 后按脚本产生 `session/event`，并按真实 tools runtime 的方式
 * 执行工具、校验 `output.schema`、把结果作为 `tool/result` 写回。
 *
 * 关键点：工具返回值必须是对象。上游真实的报错是
 * `tool "ask_user_question" returned invalid output: "value" must be an object`，
 * 这里用同一句话复现，回归测试才有意义。
 */

/** 按脚本执行一轮；`tool` 步骤会调用真实注册的工具定义。 */
export function createFakeHarness(turns) {
  const messages = []
  const events = []
  const createOptions = []
  const tools = new Map()
  const toolResults = []
  const toolErrors = []
  let listener = null
  let errorListener = null
  let turnSeq = 0
  let selection = null
  let disposed = false

  const emit = event => {
    events.push(event)
    listener?.(null, event)
  }

  const validate = (name, schema, value) => {
    if (schema !== undefined && schema !== null && schema.type === 'object') {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new Error(`tool "${name}" returned invalid output: "value" must be an object`)
      }
    }
    const required = Array.isArray(schema?.required) ? schema.required : []
    for (const key of required) {
      if (value?.[key] === undefined) {
        throw new Error(`tool "${name}" returned invalid output: missing "${key}"`)
      }
    }
  }

  const callTool = async (name, args) => {
    const definition = tools.get(name)
    if (definition === undefined) throw new Error(`tool "${name}" is not registered`)
    const callId = `c-${toolResults.length + toolErrors.length + 1}`
    emit({ type: 'tool/call', data: { callId, name, arguments: JSON.stringify(args) } })
    let text
    let ok = true
    try {
      const value = await definition.execute(args, {})
      validate(name, definition.output?.schema, value)
      text = definition.output?.render === undefined
        ? JSON.stringify(value)
        : definition.output.render(args, value).map(part => part.text ?? '').join('')
      toolResults.push({ name, value })
    } catch (error) {
      ok = false
      text = `Error: ${error instanceof Error ? error.message : String(error)}`
      toolErrors.push({ name, message: text })
    }
    emit({
      type: 'tool/result',
      data: {
        message: {
          content: [{
            type: 'tool-result',
            toolCallId: callId,
            isError: !ok,
            content: [{ type: 'text', text }],
          }],
        },
      },
    })
    return ok
  }

  const runTurn = async script => {
    const turn = turnSeq
    emit({ type: 'turn/start', data: { turn } })
    emit({ type: 'step/start', data: { turn, step: 1 } })
    if (script.reasoning !== undefined) {
      emit({
        type: 'assistant/chunk',
        data: { turn, step: 1, chunk: { type: 'reasoning-delta', index: 0, text: script.reasoning } },
      })
    }
    for (const step of script.steps ?? []) {
      if (step.tool !== undefined) await callTool(step.tool, step.args ?? {})
    }
    if (script.text !== undefined && script.text !== '') {
      emit({ type: 'assistant/chunk', data: { turn, step: 1, chunk: { type: 'text-delta', text: script.text } } })
      emit({
        type: 'assistant/message',
        data: {
          message: { content: [{ type: 'text', text: script.text }] },
          usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 0 },
        },
      })
    }
    emit({ type: 'step/end', data: { turn, step: 1 } })
    if (script.reason === 'error') {
      errorListener?.({ error: script.error ?? { code: 'AUTH', message: 'provider exploded' } })
      emit({ type: 'turn/end', data: { turn, reason: { kind: 'error', error: script.error ?? { code: 'AUTH', message: 'provider exploded' } } } })
      return
    }
    emit({ type: 'turn/end', data: { turn, reason: { kind: script.reason ?? 'completed' } } })
  }

  const agent = {
    status: 'idle',
    session: { events },
    model: {
      current: () => selection,
      select(next) { selection = next },
    },
    followup(message) {
      messages.push(message)
      turnSeq += 1
      const script = turns[turnSeq - 1]
      if (script === undefined) {
        errorListener?.({ error: { message: `no script for turn ${turnSeq}` } })
        emit({ type: 'turn/end', data: { turn: turnSeq, reason: { kind: 'error', error: { message: `no script for turn ${turnSeq}` } } } })
        return
      }
      void runTurn(script)
    },
    inject() {},
    cancel() {},
    whenIdle: async () => {},
  }

  const install = setup => {
    setup?.({
      on(name, fn) {
        if (name === 'session/event') listener = fn
        if (name === 'agent/error') errorListener = fn
        return () => {}
      },
      systemPrompt: { section: () => () => {} },
      tools: {
        register(definition) { tools.set(definition.name, definition) },
        guard() {},
      },
    })
  }

  return {
    factory: {
      async create(options) {
        createOptions.push(options)
        install(options.setup)
        return { agent, dispose: async () => { disposed = true } }
      },
      async resume() {
        // 第一次总是"会话不存在"，走 create；与真实冷启动一致。
        throw new Error('missing session')
      },
    },
    messages,
    events,
    createOptions,
    tools,
    toolResults,
    toolErrors,
    isDisposed: () => disposed,
    registered: name => tools.has(name),
  }
}
