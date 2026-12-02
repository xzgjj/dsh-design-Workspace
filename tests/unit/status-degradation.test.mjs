/**
 * 状态降级的单元测试：缺服务、服务抛错、无磁盘都不能让 `/status` 变红。
 *
 * 这些分支正是 P0 G4 的验收点，逐条覆盖而不是只测一次 happy path。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { readStatusView } from '../../lib/host/index.js'

function services(overrides = {}) {
  const map = new Map(Object.entries(overrides))
  return { get: name => map.get(name) }
}

const BASE = {
  packageVersion: '0.1.0',
  capabilities: ['entry', 'status'],
  dataDir: 'Z:/definitely-not-there/des-design',
}

test('服务全缺时：模型/智能体/技能全降级，磁盘 null，接口仍成功', async () => {
  const view = await readStatusView({ ...BASE, services: services() })
  assert.equal(view.model.current, null)
  assert.equal(view.agent.available, false)
  assert.deepEqual(view.skills, { ppt: false, page: false, card: false, humanizer: false, voice: false })
  assert.equal(view.disk.freeBytes, null)
  assert.equal(view.engine.ok, false)
  assert.deepEqual(view.capabilities, ['entry', 'status'])
  assert.equal(view.contractVersion, 1)
})

test('默认模型与智能体就绪时如实上报', async () => {
  const view = await readStatusView({
    ...BASE,
    services: services({
      agentDefaultModel: { currentSelection: () => ({ provider: 'deepseek', model: 'chat' }) },
      agents: { name: 'agents' },
    }),
  })
  assert.deepEqual(view.model.current, { provider: 'deepseek', model: 'chat' })
  assert.equal(view.agent.available, true)
})

test('技能表按名称识别五类能力，缺哪个就 false', async () => {
  const view = await readStatusView({
    ...BASE,
    services: services({ skills: { list: () => [{ name: 'dsh-ppt' }, { id: 'guizang-page' }, 'social-card', { name: 'humanizer' }] } }),
  })
  assert.deepEqual(view.skills, { ppt: true, page: true, card: true, humanizer: true, voice: false })
})

test('技能服务返回非数组时不崩，按缺失降级', async () => {
  const view = await readStatusView({
    ...BASE,
    services: services({ skills: { list: () => ({ skills: [{ name: 'dsh-ppt' }] }) } }),
  })
  assert.deepEqual(view.skills, { ppt: false, page: false, card: false, humanizer: false, voice: false })
})

/**
 * 回归：宿主 `dsh-skill` 的 `list()` 是 async（返回 Promise），旧实现直接
 * `.map` 会抛 `listSkills(...).map is not a function` → `/status` 500 →
 * 客户端心跳 3 s 内撤掉左栏入口（桌面实测 2026-12-02）。
 */
test('技能服务异步 list()（宿主真实形态）能识别，不把 Promise 当数组', async () => {
  const view = await readStatusView({
    ...BASE,
    services: services({
      skills: { list: async () => [{ name: 'dsh-ppt' }, { id: 'guizang-page' }, 'social-card', { name: 'humanizer' }, { name: 'voice-input' }] },
    }),
  })
  assert.deepEqual(view.skills, { ppt: true, page: true, card: true, humanizer: true, voice: true })
})

test('服务读取抛错时降级而不透传异常', async () => {
  const view = await readStatusView({
    ...BASE,
    services: services({
      agentDefaultModel: {
        currentSelection: () => {
          throw new Error('model registry down')
        },
      },
      skills: {
        list: () => {
          throw new Error('skills down')
        },
      },
      agents: undefined,
    }),
  })
  assert.equal(view.model.current, null)
  assert.deepEqual(view.skills, { ppt: false, page: false, card: false, humanizer: false, voice: false })
})
