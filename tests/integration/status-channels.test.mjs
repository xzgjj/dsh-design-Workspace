/**
 * `connection.fetch` 通道集成：不要求 Host 头，但仍拒绝跨站与 Origin: null。
 *
 * 这是 P0 A9 的双通道验收之一；webServer 通道由 `status.test.mjs` 覆盖。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { apply } from '../../lib/host/index.js'

function boot({ services } = {}) {
  let spec
  const map = new Map(Object.entries(services ?? {}))
  const ctx = {
    connection: {
      fetch: {
        register(candidate) {
          spec = candidate
          return () => {
            spec = undefined
          }
        },
      },
    },
    get(name) {
      if (name === 'connection') return ctx.connection
      return map.get(name)
    },
    effect() {},
  }
  apply(ctx, { dataDir: 'C:/tmp/des-design-test' })
  assert.ok(spec, 'connection.fetch 未注册')
  return spec
}

const URL_STATUS = 'http://127.0.0.1/des-design/api/status'

test('未 inject connection 时只经 ctx.get 读取，不触发属性代理异常', () => {
  let spec
  const connection = {
    fetch: {
      register(candidate) {
        spec = candidate
        return () => {}
      },
    },
  }
  const base = {
    get(name) {
      return name === 'connection' ? connection : undefined
    },
    effect() {},
  }
  const ctx = new Proxy(base, {
    get(target, prop) {
      if (prop === 'connection') throw new Error('cannot get property "connection" without inject')
      return Reflect.get(target, prop)
    },
  })
  apply(ctx, { dataDir: 'C:/tmp/des-design-test' })
  assert.equal(spec?.path, '/des-design/api')
})

test('connection.fetch 注册前缀与五个方法，GET 返回 200', async () => {
  const spec = boot()
  assert.equal(spec.path, '/des-design/api')
  assert.deepEqual(spec.methods, ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE'])
  const response = await spec.fetch(new Request(URL_STATUS))
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.ok, true)
  assert.equal(body.data.contractVersion, 1)
})

test('connection.fetch 通道拒绝 cross-site 与 Origin: null', async () => {
  const spec = boot()
  const crossSite = await spec.fetch(new Request(URL_STATUS, { headers: { 'sec-fetch-site': 'cross-site' } }))
  assert.equal(crossSite.status, 403)

  const nullOrigin = await spec.fetch(new Request(URL_STATUS, { headers: { origin: 'null' } }))
  assert.equal(nullOrigin.status, 403)
})

test('connection.fetch 通道的未知路径与方法边界一致', async () => {
  const spec = boot()
  const missing = await spec.fetch(new Request('http://127.0.0.1/des-design/api/nope'))
  assert.equal(missing.status, 404)

  const wrong = await spec.fetch(new Request(URL_STATUS, { method: 'POST' }))
  assert.equal(wrong.status, 405)
  assert.equal(wrong.headers.get('allow'), 'GET, HEAD')
})

test('服务就绪时状态如实上报模型/智能体/技能', async () => {
  const spec = boot({
    services: {
      agentDefaultModel: { currentSelection: () => ({ provider: 'deepseek', model: 'chat' }) },
      agents: { name: 'agents' },
      skills: { list: () => [{ name: 'dsh-ppt' }, { name: 'guizang-page' }, { name: 'humanizer' }] },
    },
  })
  const response = await spec.fetch(new Request(URL_STATUS))
  const body = await response.json()
  assert.deepEqual(body.data.model.current, { provider: 'deepseek', model: 'chat' })
  assert.equal(body.data.agent.available, true)
  assert.equal(body.data.skills.ppt, true)
  assert.equal(body.data.skills.page, true)
  assert.equal(body.data.skills.card, false)
  assert.equal(body.data.skills.humanizer, true)
})
