/**
 * 入口契约单测：在假 window/document 上加载打包后的 client bundle，
 * 断言它注册了 `sidebar.panellist`（order 4）与同名 `main`，且文案键可解析。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

function makeDocument() {
  const heads = []
  return {
    created: [],
    createElement(tag) {
      const element = {
        tagName: tag,
        dataset: {},
        textContent: '',
        remove() {
          const index = heads.indexOf(element)
          if (index >= 0) heads.splice(index, 1)
        },
      }
      this.created.push(element)
      return element
    },
    head: {
      append(element) {
        heads.push(element)
      },
    },
    heads,
  }
}

const ReactStub = {
  createElement: () => ({ type: 'stub' }),
  useState: initial => [initial, () => {}],
  useEffect: () => {},
  Fragment: 'fragment',
}

test('client bundle 注册左栏入口与整页面板，并带 1.5 秒心跳（N-06）', async () => {
  const document = makeDocument()
  const loads = []
  const registrations = []
  const localeRegisters = []
  let heartbeat = null
  let effectCleanup = null

  const loader = { load: spec => loads.push(spec) }

  globalThis.window = { __ModuleLoader__: loader }
  globalThis.document = document
  const realSetInterval = globalThis.setInterval
  globalThis.setInterval = (fn, ms) => {
    heartbeat = { fn, ms }
    return { unref() {} }
  }

  try {
    await import('../../lib/client.js')
    assert.equal(loads.length, 1)
    assert.equal(loads[0].id, 'des-design')

    const module = loads[0].factory(name => {
      assert.equal(name, 'react')
      return ReactStub
    })
    assert.deepEqual(module.inject, ['slots', 'locale'])

    module.apply({
      slots: {
        register(args, component) {
          registrations.push({ args, component })
          return () => {}
        },
        inject(name, factory) {
          const dispose = factory()
          return dispose
        },
      },
      locale: {
        register(namespace, lang, dict) {
          localeRegisters.push({ namespace, lang, dict })
          return () => {}
        },
        bind() {
          return key => {
            assert.ok(key.length > 0)
            return key
          }
        },
      },
      effect(callback) {
        effectCleanup = callback()
        return effectCleanup
      },
    })

    const panel = registrations.find(row => row.args.name === 'sidebar.panellist')
    const main = registrations.find(row => row.args.name === 'main')
    assert.ok(panel, '缺少 sidebar.panellist 注册')
    assert.ok(main, '缺少 main 注册')
    assert.equal(panel.args.id, 'des-design')
    assert.equal(panel.args.order, 4)
    assert.equal(typeof panel.args.label, 'function')
    assert.equal(main.args.key, 'des-design')

    assert.equal(localeRegisters.length, 2)
    assert.ok(localeRegisters.some(row => row.lang === 'zh'))
    assert.ok(localeRegisters.some(row => row.lang === 'en'))
    assert.ok(localeRegisters[0].dict['tab.label'])

    assert.ok(heartbeat, '心跳没有启动')
    assert.equal(heartbeat.ms, 1500)
  } finally {
    effectCleanup?.()
    globalThis.setInterval = realSetInterval
    delete globalThis.window
    delete globalThis.document
  }
})
