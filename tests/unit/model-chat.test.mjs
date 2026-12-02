/**
 * 模型对话：流式增量、计划解析、取消保留半截、无模型降级。
 *
 * 用假 `llm` 服务，不触网；事件形状与真实宿主一致（text-delta / usage / finish）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

const HOST = new URL('../../lib/host/index.js', import.meta.url)

function fakeLlm(options) {
  return {
    async prepareCall() {
      return {
        config: {},
        async *stream(input) {
          const isPlan = String(input.system).includes('规划器')
          if (isPlan) {
            yield { type: 'text-delta', text: options.plan ?? '' }
            yield { type: 'finish', reason: { kind: 'stop' } }
            return
          }
          let index = 0
          for (const piece of options.pieces ?? []) {
            yield { type: 'text-delta', text: piece }
            if (options.abortAfterFirst === true && index === 0) options.controller.abort()
            index += 1
          }
          if (options.usage !== undefined) yield { type: 'usage', usage: options.usage }
          yield { type: 'finish', reason: { kind: 'stop' } }
        },
      }
    },
  }
}

const ROUTE = { provider: 'deepseek', model: 'v4' }

test('创建类意图才会触发第二次计划调用', async () => {
  const { shouldPlan } = await import(HOST.href)
  assert.equal(shouldPlan('帮我做一份季度复盘 PPT'), true)
  assert.equal(shouldPlan('做一个产品落地页'), true)
  assert.equal(shouldPlan('解释一下什么是留白'), false)
  assert.equal(shouldPlan('这段文案怎么样'), false)
})

test('流式正文 + 计划 + 真实 usage 统计', async () => {
  const { runDesignChat } = await import(HOST.href)
  const controller = new AbortController()
  const deltas = []
  const deps = {
    llm: fakeLlm({
      pieces: ['先给结论：', '做 8 页复盘。'],
      plan: '{"kind":"ppt","title":"季度复盘","outline":["封面","收入","成本","计划"]}',
      usage: { inputTokens: 100, outputTokens: 50, cacheReadTokens: 80, contextWindow: 1000 },
    }),
    selection: () => ROUTE,
  }
  const outcome = await runDesignChat(deps, { message: '帮我做一份季度复盘 PPT' }, { signal: controller.signal, onDelta: text => deltas.push(text) })
  assert.equal(outcome.reply, '先给结论：做 8 页复盘。')
  assert.equal(deltas.join(''), outcome.reply)
  assert.equal(outcome.plan.kind, 'ppt')
  assert.equal(outcome.plan.outline.length, 4)
  assert.equal(outcome.stats.tokensIn, 100)
  assert.equal(outcome.stats.tokensOut, 50)
  assert.equal(outcome.stats.cacheHitPercent, 80)
  assert.equal(outcome.stats.contextPercent, 10)
  assert.equal(outcome.canceled, false)
})

test('模型输出非 JSON 计划时只丢计划，不丢正文', async () => {
  const { runDesignChat } = await import(HOST.href)
  const controller = new AbortController()
  const deps = {
    llm: fakeLlm({ pieces: ['正文'], plan: '抱歉，我不能输出计划。' }),
    selection: () => ROUTE,
  }
  const outcome = await runDesignChat(deps, { message: '做三张上新卡片' }, { signal: controller.signal })
  assert.equal(outcome.reply, '正文')
  assert.equal(outcome.plan, null)
})

test('取消：保留已经生成的部分并标记 canceled', async () => {
  const { runDesignChat } = await import(HOST.href)
  const controller = new AbortController()
  const deps = {
    llm: fakeLlm({ pieces: ['第一句。', '第二句。'], abortAfterFirst: true, controller }),
    selection: () => ROUTE,
  }
  const outcome = await runDesignChat(deps, { message: '随便聊聊' }, { signal: controller.signal })
  assert.equal(outcome.canceled, true)
  assert.match(outcome.reply, /第一句/)
})

test('没有默认模型时抛 NO_MODEL，不落空回答', async () => {
  const { runDesignChat } = await import(HOST.href)
  await assert.rejects(
    () => runDesignChat({ selection: () => null }, { message: '你好' }, { signal: new AbortController().signal }),
    error => error.code === 'NO_MODEL',
  )
})
