/**
 * SSE 保活单测（`src/host/conversation/sse-response.ts`）。
 *
 * 回归点：长工具回合几十秒没有业务帧时，连接必须一直有动静；否则中间层按空闲
 * 断开，客户端永远等不到 `done`，界面就是“卡住无反馈”。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { KEEP_ALIVE_MS, withHeartbeat } from '../../lib/sse-response.js'

/** 手动放行的异步源：只有 `release()` 之后才产出下一帧。 */
function gatedSource() {
  let release = () => {}
  const gate = () => new Promise(resolve => { release = resolve })
  const frames = (async function* () {
    yield 'event: delta\ndata: {"text":"半句"}\n\n'
    await gate()
    yield 'event: done\ndata: {"reply":"半句"}\n\n'
  })()
  return { frames, release: () => release() }
}

test('业务帧原样透传，空闲超过间隔插注释帧', async () => {
  assert.equal(KEEP_ALIVE_MS, 15_000)
  const source = gatedSource()
  const controller = new AbortController()
  const out = []
  // 30ms 后放行第二帧；这期间心跳间隔 10ms，至少应插两条注释。
  setTimeout(source.release, 30)
  for await (const frame of withHeartbeat(source.frames, controller.signal, 10)) out.push(frame)
  assert.equal(out[0], 'event: delta\ndata: {"text":"半句"}\n\n')
  assert.ok(out.includes(': keep-alive\n\n'), '空闲时必须发注释帧')
  assert.equal(out.at(-1), 'event: done\ndata: {"reply":"半句"}\n\n')
})

test('取消后不再产出帧，也不挂住调用方', async () => {
  const controller = new AbortController()
  const source = (async function* () {
    while (true) {
      await new Promise(resolve => setTimeout(resolve, 5))
      yield 'event: tick\ndata: {}\n\n'
    }
  })()
  const out = []
  const generator = withHeartbeat(source, controller.signal, 5)
  for await (const frame of generator) {
    out.push(frame)
    controller.abort()
  }
  assert.ok(out.length >= 1)
  // 取消后循环必须结束：能走到这里就说明没有死循环。
  assert.equal(out.at(-1).startsWith('event:'), true)
})
