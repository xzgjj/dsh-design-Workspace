/**
 * 设计域 Agent 装配单测（`src/host/conversation/design-agent.ts`）。
 *
 * 锁两件事：denylist 只杀危险族、不误杀普通工具；工厂包装保留原 setup，
 * 并在其后挂人格段与单调守卫（create / resume 两条路径一致）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { DENIED_REASON, allowsDesignTool, designFactory, designGuard, designScopedContext, mountDesignScope } from '../../lib/design-agent.js'

/** 记录 setup 调用顺序的假 scope。 */
function fakeScope() {
  const calls = []
  return {
    calls,
    on: () => () => {},
    systemPrompt: {
      section: section => {
        calls.push(['section', section])
        return () => {}
      },
    },
    tools: {
      guard: guard => {
        calls.push(['guard', guard])
        return () => {}
      },
    },
  }
}

test('终端、后台任务、子代理、worktree 与 MCP 一律拒绝', () => {
  for (const name of ['terminal', 'bash', 'pwsh', 'shell', 'job', 'subagent', 'worktree', 'mcp__rea__read_bytes']) {
    assert.equal(allowsDesignTool(name), false, name)
    assert.equal(designGuard({ name }), DENIED_REASON)
  }
})

test('文件、计划、技能、ppt_*、联网与提问放行；未知普通工具不误杀', () => {
  for (const name of ['str_replace_editor', 'read_file', 'plan', 'goal', 'skill', 'ppt_create', 'rea_web_search', 'ask_user_question', 'some_future_tool']) {
    assert.equal(allowsDesignTool(name), true, name)
    assert.equal(designGuard({ name }), undefined)
  }
})

test('mountDesignScope 先挂人格段再挂守卫，人格段排在 rea-workbench 之后', () => {
  const scope = fakeScope()
  mountDesignScope(scope)
  assert.deepEqual(scope.calls.map(call => call[0]), ['section', 'guard'])
  const section = scope.calls[0][1]
  assert.equal(section.name, 'design-workbench')
  assert.ok(section.order > 90)
  assert.match(section.text, /唯一/)

  const guard = scope.calls[1][1]
  assert.equal(guard({ name: 'bash' }), DENIED_REASON)
  assert.equal(guard({ name: 'read_file' }), undefined)
})

test('designScopedContext 只吞 rea-workbench，其它 section 原样转发', () => {
  const scope = fakeScope()
  const scoped = designScopedContext(scope)
  scoped.systemPrompt.section({ name: 'rea-workbench', order: 90, text: '逆向' })
  scoped.systemPrompt.section({ name: 'custom', order: 20, text: '保留' })
  assert.deepEqual(scope.calls.map(call => call[1].name), ['custom'])
})

test('工厂包装保留原 setup 且 create / resume 都套同一层', async () => {
  const order = []
  const scopes = []
  const factory = {
    create: async options => {
      order.push('create')
      const scope = fakeScope()
      await options.setup?.(scope)
      scopes.push(scope)
      return { agent: {}, dispose: async () => {} }
    },
    resume: async options => {
      order.push('resume')
      const scope = fakeScope()
      await options.setup?.(scope)
      scopes.push(scope)
      return { agent: {}, dispose: async () => {} }
    },
  }
  const wrapped = designFactory(factory)
  await wrapped.create({ sessionId: 's1', setup: () => order.push('setup') })
  await wrapped.resume({ resumeSessionId: 's1' })

  assert.deepEqual(order, ['create', 'setup', 'resume'])
  for (const scope of scopes) {
    assert.equal(scope.calls[0][1].name, 'design-workbench')
    assert.equal(scope.calls[1][0], 'guard')
  }
})

test('工厂在 setup 内挂载 des-design preset，create/resume 都挂且只登记一次', async () => {
  const mounted = []
  let resolves = 0
  const presets = {
    resolve: async () => {
      resolves += 1
      return { id: 'des-design' }
    },
    register: async () => async () => {},
    mount: async (_ctx, id) => {
      mounted.push(id)
    },
  }
  const factory = {
    create: async options => {
      await options.setup?.({ on: () => () => {}, systemPrompt: { section: () => () => {} } })
      return { agent: {}, dispose: async () => {} }
    },
    resume: async options => {
      await options.setup?.({ on: () => () => {}, systemPrompt: { section: () => () => {} } })
      return { agent: {}, dispose: async () => {} }
    },
  }
  const wrapped = designFactory(factory, presets)
  await wrapped.create({ sessionId: 's1' })
  await wrapped.resume({ resumeSessionId: 's1' })
  assert.deepEqual(mounted, ['des-design', 'des-design'])
  assert.equal(resolves, 1)
})

test('preset 不可挂载时保持旧装配（不阻塞 create）', async () => {
  const factory = {
    create: async options => {
      const scope = fakeScope()
      await options.setup?.(scope)
      assert.deepEqual(scope.calls.map(call => call[0]), ['section', 'guard'])
      return { agent: {}, dispose: async () => {} }
    },
  }
  const wrapped = designFactory(factory, { resolve: async () => ({ id: 'des-design' }), register: async () => async () => {} })
  await wrapped.create({ sessionId: 's1' })
})
