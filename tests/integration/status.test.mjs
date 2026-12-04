/**
 * `/des-design/api` 集成测试：真实 HTTP server 驱动同一 handler。
 * 断言状态信封、403 栅栏、404/405 边界与 HEAD 行为。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer, request as httpRequest } from 'node:http'
import { once } from 'node:events'

import { apply } from '../../lib/host/index.js'

/** 起一个只挂本插件 provider 的假宿主，返回 server 与清理函数。 */
async function boot() {
  let route
  const cleanups = []
  const ctx = {
    webServer: {
      register(candidate) {
        route = candidate
        const dispose = () => {
          route = undefined
        }
        cleanups.push(dispose)
        return dispose
      },
    },
    get() {
      return undefined
    },
    effect(callback) {
      const dispose = callback()
      cleanups.push(dispose)
      return dispose
    },
  }

  apply(ctx, { dataDir: 'C:/tmp/des-design-test' })

  assert.equal(route.kind, 'prefix')
  assert.equal(route.path, '/des-design/api')

    const server = createServer((req, res) => route.handler(req, res))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const port = server.address().port

  return {
    port,
    async close() {
      server.close()
      await once(server, 'close')
      for (const dispose of cleanups) dispose()
    },
  }
}

/** 发一个可控 Host/Origin 的请求。 */
function request(port, path, options = {}) {
  const { method = 'GET', headers = {} } = options
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { host: '127.0.0.1', port, path, method, headers },
      res => {
        let body = ''
        res.on('data', chunk => {
          body += chunk
        })
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }))
      },
    )
    req.on('error', reject)
    req.end()
  })
}

test('GET /status 返回契约与引擎未接入状态', async () => {
  const app = await boot()
  try {
    const response = await request(app.port, '/des-design/api/status', {
      headers: { host: `127.0.0.1:${app.port}` },
    })
    assert.equal(response.status, 200)
    assert.match(String(response.headers['content-type']), /application\/json/)
    const body = JSON.parse(response.body)
    assert.equal(body.ok, true)
    assert.equal(body.data.app, 'des-design')
    assert.equal(body.data.contractVersion, 1)
    assert.equal(body.data.engine.ok, false)
    assert.deepEqual(body.data.capabilities, ['entry', 'status', 'projects', 'library', 'assets', 'examples', 'bridge'])
    assert.equal(body.data.model.current, null)
    assert.equal(body.data.adapterVersion, 0)
    assert.equal(body.data.agent.available, false)
    assert.deepEqual(body.data.engine.capabilities, {})
    assert.deepEqual(body.data.skills, { ppt: false, page: false, card: false, humanizer: false, voice: false })
    assert.deepEqual(body.data.queue, { running: 0, queued: 0 })
    assert.ok(body.data.disk.freeBytes === null || Number.isInteger(body.data.disk.freeBytes))
  } finally {
    await app.close()
  }
})

test('HEAD /status 只回头，不返回 body', async () => {
  const app = await boot()
  try {
    const response = await request(app.port, '/des-design/api/status', {
      method: 'HEAD',
      headers: { host: `127.0.0.1:${app.port}` },
    })
    assert.equal(response.status, 200)
    assert.equal(response.body, '')
  } finally {
    await app.close()
  }
})

test('Origin: null 一律 403', async () => {
  const app = await boot()
  try {
    const response = await request(app.port, '/des-design/api/status', {
      headers: { host: `127.0.0.1:${app.port}`, origin: 'null' },
    })
    assert.equal(response.status, 403)
    assert.equal(JSON.parse(response.body).error.code, 'FORBIDDEN')
  } finally {
    await app.close()
  }
})

test('cross-site 请求 403', async () => {
  const app = await boot()
  try {
    const response = await request(app.port, '/des-design/api/status', {
      headers: { host: `127.0.0.1:${app.port}`, 'sec-fetch-site': 'cross-site' },
    })
    assert.equal(response.status, 403)
  } finally {
    await app.close()
  }
})

test('未知路径 404，方法不对 405 且带 Allow', async () => {
  const app = await boot()
  try {
    const missing = await request(app.port, '/des-design/api/nope', {
      headers: { host: `127.0.0.1:${app.port}` },
    })
    assert.equal(missing.status, 404)
    assert.equal(JSON.parse(missing.body).error.code, 'NOT_FOUND')

    const wrongMethod = await request(app.port, '/des-design/api/status', {
      method: 'POST',
      headers: { host: `127.0.0.1:${app.port}` },
    })
    assert.equal(wrongMethod.status, 405)
    assert.equal(wrongMethod.headers.allow, 'GET, HEAD')
    assert.equal(JSON.parse(wrongMethod.body).error.code, 'METHOD_NOT_ALLOWED')
  } finally {
    await app.close()
  }
})
