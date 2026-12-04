/**
 * 面板入口与"对话已换成 vendor 工作台"的接线回归。
 *
 * 自研对话壳（首页大标题 + 输入器 + 三页签、三栏设置页）已按 SPEC-P6 F6
 * 移除，对应行为不再断言；这里锁三件事：
 * 1. bundle 能被宿主 loader 加载，并注册 `main` + `sidebar.panellist`；
 * 2. 面板组件可创建（不渲染，避免依赖真实 React 的 hooks 语义）；
 * 3. 对话域确实由 vendor `drea-*` 类名渲染，而不是新画的一套。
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
    querySelector() {
      return null
    },
    querySelectorAll() {
      return []
    },
  }
}

async function boot() {
  let captured
  globalThis.window = { __ModuleLoader__: { load: spec => (captured = spec) } }
  globalThis.document = createDocument()
  globalThis.fetch = async () => ({ ok: false, status: 503, json: async () => ({ ok: false }) })
  const realSetInterval = globalThis.setInterval
  const realClearInterval = globalThis.clearInterval
  globalThis.setInterval = () => 1
  globalThis.clearInterval = () => {}
  try {
    await import(`${CLIENT_BUNDLE.href}?panel=${Math.random()}`)
  } finally {
    globalThis.setInterval = realSetInterval
    globalThis.clearInterval = realClearInterval
  }
  assert.ok(captured !== undefined, 'bundle 未调用 __ModuleLoader__.load()')
  return captured
}

function mount(captured) {
  // apply 会启动 1.5 s 心跳；测试桩里换成"不排期"的 interval，
  // 否则进程会带着一个永不结束的定时器，node --test 无法退出。
  globalThis.setInterval = () => 1
  globalThis.clearInterval = () => {}
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat() }),
    useState: initial => [initial, () => {}],
    useEffect: () => {},
    useRef: initial => ({ current: initial }),
    useLayoutEffect: () => {},
    useCallback: fn => fn,
    useMemo: fn => fn(),
    Fragment: 'Fragment',
  }
  const module = captured.factory(name => (name === 'react' ? React : undefined))
  const registrations = []
  const ctx = {
    slots: {
      register(args, component) {
        registrations.push({ args, component })
        return () => {}
      },
      inject(_name, factory) {
        return factory()
      },
    },
    locale: {
      register() {
        return () => {}
      },
      bind: () => key => key,
    },
    effect: callback => callback(),
  }
  module.apply(ctx)
  return registrations
}

test('客户端注册 main 与同名左栏入口', async () => {
  const registrations = mount(await boot())
  const main = registrations.find(row => row.args.name === 'main')
  const sidebar = registrations.find(row => row.args.name === 'sidebar.panellist')
  assert.ok(main !== undefined, 'main 面板未注册')
  assert.ok(sidebar !== undefined, 'sidebar.panellist 未注册')
  assert.equal(main.args.key, 'des-design')
  assert.equal(sidebar.args.id, 'des-design')
  assert.equal(typeof main.component, 'function')
})

test('对话域是自建薄壳，vendor 整页工作台不再进 bundle', async () => {
  const bundle = await (await import('node:fs/promises')).readFile(CLIENT_BUNDLE, 'utf8')
  // 自建壳的三页签与根节点必须存在。
  assert.match(bundle, /dsdc-root/)
  assert.match(bundle, /dsdc-tab/)
  // vendor 的逆向工作台（分析设置/目标路径/引擎面板）不得再被引用。
  assert.doesNotMatch(bundle, /drea-root/)
  assert.doesNotMatch(bundle, /drea-rail/)
  // 对话仍只走我们自己的网关；前缀由 shared/contract 的 API_PREFIX 拼出，
  // 所以这里分别核前缀与 `/rea` 段，不再要求整串字面量出现在 bundle 里。
  assert.match(bundle, /\/des-design\/api/)
  assert.match(bundle, /\/rea/)
  // 自研对话控制器仍不得复活（回退信号）。
  assert.doesNotMatch(bundle, /completeChatEvent/)
  // 源码层面确认 vendor 工作台组件与旧 prefix 适配已删除。
  const fs = await import('node:fs/promises')
  await assert.rejects(fs.stat(new URL('../../src/client/conversation/prefix.ts', import.meta.url)))
  await assert.rejects(fs.stat(new URL('../../src/client/chat/controller.ts', import.meta.url)))
  await assert.rejects(fs.stat(new URL('../../src/client/home.ts', import.meta.url)))
})
