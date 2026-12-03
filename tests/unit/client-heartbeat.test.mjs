/**
 * 心跳启停行为（N-06）：1.5 s × 连续 2 次失败才卸载，连续 2 次成功才挂回。
 *
 * 用假计时器与可控 fetch 驱动，不依赖真实时间。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

const CLIENT_BUNDLE = new URL('../../lib/client.js', import.meta.url)

function createDocument() {
  return {
    head: { append() {} },
    createElement() {
      return { dataset: {}, textContent: '', remove() {} }
    },
    addEventListener() {},
    removeEventListener() {},
    getElementById() {
      return { focus() {} }
    },
  }
}

function createReact() {
  return {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat() }),
    useState: initial => [initial, () => {}],
    useEffect: effect => {
      effect()
    },
    Fragment: 'Fragment',
  }
}

async function boot() {
  let captured
  globalThis.window = { __ModuleLoader__: { load: spec => (captured = spec) } }
  globalThis.document = createDocument()
  let online = false
  globalThis.fetch = async () => ({ ok: online, status: online ? 200 : 503, json: async () => ({ ok: online, data: null }) })

  const realSetInterval = globalThis.setInterval
  const realClearInterval = globalThis.clearInterval
  const ticks = []
  globalThis.setInterval = (callback, ms) => {
    ticks.push({ callback, ms })
    return ticks.length
  }
  globalThis.clearInterval = () => {}

  await import(`${CLIENT_BUNDLE.href}?hb=${Math.random()}`)
  const registrations = []
  const disposed = []
  const ctx = {
    slots: {
      register(args, component) {
        registrations.push(args.name)
        return () => disposed.push(args.name)
      },
      inject(name, factory) {
        return factory()
      },
    },
    locale: { register: () => () => {}, bind: () => key => key },
    effect: callback => callback(),
  }
  captured.factory(name => (name === 'react' ? createReact() : undefined)).apply(ctx)

  return {
    ticks,
    registrations,
    disposed,
    setOnline(value) {
      online = value
    },
    restore() {
      globalThis.setInterval = realSetInterval
      globalThis.clearInterval = realClearInterval
      delete globalThis.window
      delete globalThis.document
      delete globalThis.fetch
    },
  }
}

async function flush() {
  await new Promise(resolve => setImmediate(resolve))
  await new Promise(resolve => setImmediate(resolve))
}

test('心跳周期 1.5 s，连续 1 次失败不卸载，2 次失败才卸载', async () => {
  const app = await boot()
  try {
    assert.equal(app.ticks.length, 1)
    assert.equal(app.ticks[0].ms, 1500)
    assert.deepEqual(app.registrations, ['settings.plugins.tab', 'main', 'sidebar.panellist'])

    app.ticks[0].callback()
    await flush()
    assert.deepEqual(app.disposed, [], '单次失败不应卸载')

    app.ticks[0].callback()
    await flush()
    assert.deepEqual(app.disposed.sort(), ['main', 'sidebar.panellist'], '连续两次失败必须卸载')
  } finally {
    app.restore()
  }
})

test('连续两次成功后重新挂回入口', async () => {
  const app = await boot()
  try {
    app.setOnline(false)
    app.ticks[0].callback()
    await flush()
    app.ticks[0].callback()
    await flush()
    assert.equal(app.disposed.length, 2)

    app.setOnline(true)
    app.ticks[0].callback()
    await flush()
    assert.equal(app.registrations.length, 3, '一次成功还不够')
    assert.deepEqual(app.registrations, ['settings.plugins.tab', 'main', 'sidebar.panellist'])

    app.ticks[0].callback()
    await flush()
    assert.deepEqual(app.registrations.slice(3), ['main', 'sidebar.panellist'], '设置页签常驻，不随心跳重注册')
  } finally {
    app.restore()
  }
})
