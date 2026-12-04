/**
 * 请求体上限的集成测试（P32-S2）。
 *
 * 走真实 provider + 真实 HTTP server：超限必须在解析前被 413 拦下，
 * 且不能用"合法 JSON 但超大"绕过。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer, request as httpRequest } from 'node:http'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { apply, MAX_BODY_BYTES } from '../../lib/host/index.js'

async function boot() {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-body-limit-'))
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
  apply(ctx, { dataDir })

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
      await rm(dataDir, { recursive: true, force: true }).catch(() => undefined)
    },
  }
}

function post(port, path, body, headers) {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { host: '127.0.0.1', port, path, method: 'POST', headers: { host: `127.0.0.1:${port}`, 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body)), ...headers } },
      res => {
        let text = ''
        res.on('data', chunk => {
          text += chunk
        })
        res.on('end', () => resolve({ status: res.statusCode, body: text }))
      },
    )
    req.on('error', reject)
    req.end(body)
  })
}

test('超过 4 MB 的 JSON → 413 PAYLOAD_TOO_LARGE', async () => {
  const app = await boot()
  try {
    const body = JSON.stringify({ kind: 'text', title: 'x'.repeat(MAX_BODY_BYTES) })
    const response = await post(app.port, '/des-design/api/projects', body)
    assert.equal(response.status, 413)
    assert.equal(JSON.parse(response.body).error.code, 'PAYLOAD_TOO_LARGE')
  } finally {
    await app.close()
  }
})

test('正常大小的建工程请求仍然通过', async () => {
  const app = await boot()
  try {
    const response = await post(app.port, '/des-design/api/projects', JSON.stringify({ kind: 'text', title: '小工程' }))
    assert.ok(response.status === 201 || response.status === 200, `状态 ${response.status}：${response.body.slice(0, 120)}`)
  } finally {
    await app.close()
  }
})
