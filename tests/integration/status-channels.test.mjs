/**
 * 启动期传输回归：`connection.fetch` 只接受 `/api/<endpoint>` 的 exact 路由，
 * 不能注册 `/des-design/api` 这种前缀；宿主必须只用 `webServer` 前缀路由。
 *
 * 回归的错误原文：
 * `connection: invalid exact Fetch route "/des-design/api"`
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer, request as httpRequest } from 'node:http'
import { once } from 'node:events'

import { apply } from '../../lib/host/index.js'

/** 复刻 dsh-client-connection 的 exact Fetch 路由校验。 */
function assertExactFetchRoute(route) {
  if (!route.path.startsWith('/api/')) {
    throw new Error(`connection: invalid exact Fetch route ${JSON.stringify(route.path)}`)
  }
  if (route.methods.length === 0) {
    throw new Error(`connection: exact Fetch route ${JSON.stringify(route.path)} declares no methods`)
  }
}

async function boot({ services } = {}) {
  let webRoute
  let fetchCalls = 0
  const map = new Map(Object.entries(services ?? {}))
  const ctx = {
    webServer: {
      register(candidate) {
        webRoute = candidate
        return () => {}
      },
    },
    // 服务真实存在也不应被使用：prefix 注册必然被 exact 路由校验拒绝。
    connection: {
      fetch: {
        register(candidate) {
          fetchCalls += 1
          assertExactFetchRoute(candidate)
          return () => {}
        },
      },
    },
    get(name) {
      return map.get(name)
    },
    effect() {},
  }

  apply(ctx, { dataDir: 'C:/tmp/des-design-test' })

  assert.equal(fetchCalls, 0, '不应向 connection.fetch 注册前缀路由')
  assert.equal(webRoute?.kind, 'prefix')
  assert.equal(webRoute?.path, '/des-design/api')

  const server = createServer((req, res) => webRoute.handler(req, res))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const port = server.address().port
  return {
    port,
    async close() {
      server.close()
      await once(server, 'close')
    },
  }
}

function request(port, path, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, path, headers }, res => {
      let body = ''
      res.on('data', chunk => {
        body += chunk
      })
      res.on('end', () => resolve({ status: res.statusCode, body }))
    })
    req.on('error', reject)
    req.end()
  })
}

test('回归：exact Fetch 路由校验确实拒绝 /des-design/api 前缀', () => {
  assert.throws(
    () => assertExactFetchRoute({ path: '/des-design/api', methods: ['GET'] }),
    /connection: invalid exact Fetch route "\/des-design\/api"/,
  )
})

test('启动不再触发 exact Fetch 路由错误，状态仍从 webServer 返回', async () => {
  const app = await boot({
    services: {
      agentDefaultModel: { currentSelection: () => ({ provider: 'deepseek', model: 'chat' }) },
      agents: { name: 'agents' },
      skills: { list: () => [{ name: 'dsh-ppt' }, { name: 'guizang-page' }, { name: 'humanizer' }] },
    },
  })
  try {
    const response = await request(app.port, '/des-design/api/status', {
      host: `127.0.0.1:${app.port}`,
    })
    assert.equal(response.status, 200)
    const body = JSON.parse(response.body)
    assert.equal(body.ok, true)
    assert.deepEqual(body.data.model.current, { provider: 'deepseek', model: 'chat' })
    assert.equal(body.data.agent.available, true)
    assert.equal(body.data.skills.ppt, true)
    assert.equal(body.data.skills.page, true)
    assert.equal(body.data.skills.card, false)
    assert.equal(body.data.skills.humanizer, true)
  } finally {
    app.close()
  }
})
