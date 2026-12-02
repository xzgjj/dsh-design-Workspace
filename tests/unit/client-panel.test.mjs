/**
 * 面板组件测试：不依赖真实 DOM/React，用最小桩渲染元素树。
 *
 * 覆盖新的信息结构：首页只有对话、左侧导航切页面、页面顶部切子标签。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

const CLIENT_BUNDLE = new URL('../../lib/client.js', import.meta.url)

const STATUS = {
  app: 'des-design',
  packageVersion: '0.1.0',
  contractVersion: 1,
  adapterVersion: 0,
  engine: { ok: false, root: null, packageVersion: null, capabilities: {} },
  agent: { available: false },
  model: { current: null },
  skills: { ppt: false, page: false, card: false, humanizer: false, voice: false },
  queue: { running: 0, queued: 0 },
  disk: { freeBytes: 1024 },
  capabilities: ['entry', 'status'],
}

const NOW = Date.now()
const PROJECTS = [
  { id: 'p1', title: '季度复盘', kind: 'ppt', revision: 3, updatedAt: NOW - 3600_000, slideCount: 12 },
  { id: 'p2', title: '产品发布页', kind: 'page', revision: 1, updatedAt: NOW - 86_400_000, slideCount: 1 },
]

function createDocument() {
  const focused = []
  return {
    focused,
    head: { append() {} },
    createElement() {
      return { dataset: {}, textContent: '', remove() {} }
    },
    addEventListener() {},
    removeEventListener() {},
    getElementById(id) {
      return { id, focus: () => focused.push(id) }
    },
  }
}

function createReact() {
  const createElement = (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat() })
  return {
    createElement,
    useState: initial => [initial, () => {}],
    useEffect: effect => {
      effect()
    },
    useRef: initial => ({ current: initial }),
    useLayoutEffect: effect => {
      effect()
    },
    Fragment: 'Fragment',
  }
}

function walk(node, visit) {
  if (node === null || node === undefined || node === false) return
  if (Array.isArray(node)) {
    for (const item of node) walk(item, visit)
    return
  }
  if (typeof node === 'string' || typeof node === 'number') {
    visit({ text: String(node) })
    return
  }
  visit(node)
  if (typeof node.type === 'function') {
    walk(node.type(node.props), visit)
    return
  }
  for (const child of node.children) walk(child, visit)
}

function collect(tree, className) {
  const hits = []
  walk(tree, node => {
    if (node.props && node.props.className === className) hits.push(node)
  })
  return hits
}

function textOf(node) {
  const parts = []
  walk(node, entry => {
    if (entry.text !== undefined) parts.push(entry.text)
  })
  return parts.join('')
}

async function renderPanel({ status = STATUS, projects = PROJECTS } = {}) {
  let captured
  globalThis.window = { __ModuleLoader__: { load: spec => (captured = spec) } }
  globalThis.document = createDocument()
  globalThis.fetch = async url => {
    if (url.includes('/projects')) return { ok: true, status: 200, json: async () => ({ ok: true, data: { items: projects, nextCursor: null } }) }
    return { ok: true, status: 200, json: async () => ({ ok: true, data: status }) }
  }
  const realSetInterval = globalThis.setInterval
  const realClearInterval = globalThis.clearInterval
  globalThis.setInterval = () => 1
  globalThis.clearInterval = () => {}
  try {
    await import(`${CLIENT_BUNDLE.href}?panel=${Math.random()}`)
    return mountPanel(captured)
  } finally {
    globalThis.setInterval = realSetInterval
    globalThis.clearInterval = realClearInterval
  }
}

function mountPanel(captured) {
  const React = createReact()
  const module = captured.factory(name => (name === 'react' ? React : undefined))
  const registrations = []
  const dicts = new Map()
  const ctx = {
    slots: {
      register(args, component) {
        registrations.push({ args, component })
        return () => {}
      },
      inject(name, factory) {
        return factory()
      },
    },
    locale: {
      register(namespace, lang, dict) {
        dicts.set(`${namespace}:${lang}`, dict)
        return () => {}
      },
      bind: namespace => (key, params = {}) => {
        const template = dicts.get(`${namespace}:zh`)?.[key] ?? key
        return String(template).replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? `{${name}}`))
      },
    },
    effect: callback => callback(),
  }
  module.apply(ctx)
  return new Promise(resolve => {
    setImmediate(() => {
      const main = registrations.find(row => row.args.name === 'main')
      assert.ok(main, 'main 面板未注册')
      resolve({ Panel: main.component })
    })
  })
}

test('首页只有对话：大标题、输入器、四个提示，没有作品卡也没有工位卡', async () => {
  const { Panel } = await renderPanel()
  const tree = Panel()
  const nav = collect(tree, 'dsd-nav-item')
  assert.equal(nav.length, 6)
  assert.deepEqual(nav.map(item => textOf(item)), ['首页', '作品', '演示文稿', '网页', '图文卡片', '文字工坊'])
  assert.equal(nav[0].props['data-active'], 'true')

  assert.match(textOf(tree), /今天想做什么/)
  assert.equal(collect(tree, 'dsd-input').length, 1)
  assert.equal(collect(tree, 'dsd-prompt').length, 4)
  assert.equal(collect(tree, 'dsd-work').length, 0)
  assert.equal(collect(tree, 'dsd-stage-visual').length, 0)
  assert.equal(collect(tree, 'dsd-tab').length, 0, '首页不应有顶部子标签')
  assert.equal(collect(tree, 'dsd-nav-pill').length, 2, '两组导航各一枚共享胶囊')
  assert.equal(collect(tree, 'dsd-page-enter').length, 1, '页面交接容器只有一层')
  assert.equal(collect(tree, 'dsd-notice').length, 1, '未配置模型时要给提示')
  assert.equal(collect(tree, 'dsd-send')[0].props.disabled, true)
})

test('点左侧「作品」进入作品页：顶部五个标签，按类型与搜索过滤', async () => {
  const { Panel } = await renderPanel()
  const nav = collect(Panel(), 'dsd-nav-item')
  nav.find(item => textOf(item) === '作品').props.onClick()
  const works = Panel()
  const tabs = collect(works, 'dsd-tab')
  assert.equal(tabs.length, 5)
  assert.equal(tabs[0].props['data-active'], 'true')
  assert.equal(collect(works, 'dsd-tab-pill').length, 1, '标签只有一枚共享胶囊')
  assert.equal(collect(works, 'dsd-work').length, 2)

  tabs.find(tab => textOf(tab) === '演示文稿').props.onClick()
  const onlyPpt = Panel()
  assert.equal(collect(onlyPpt, 'dsd-work').length, 1)
  assert.match(textOf(onlyPpt), /季度复盘/)

  const search = collect(onlyPpt, 'dsd-search')[0]
  search.props.onChange({ target: { value: '发布' } })
  const searched = Panel()
  assert.equal(collect(searched, 'dsd-work').length, 0)
  assert.match(textOf(searched), /没有匹配/)
})

test('工位页：顶部标签切换说明内容，且明确标注即将开放', async () => {
  const { Panel } = await renderPanel()
  const nav = collect(Panel(), 'dsd-nav-item')
  nav.find(item => textOf(item) === '演示文稿').props.onClick()
  const stage = Panel()
  const tabs = collect(stage, 'dsd-tab')
  assert.equal(tabs.length, 3)
  assert.match(textOf(stage), /即将开放/)
  assert.match(textOf(stage), /这个工位还在打磨/)

  tabs.find(tab => textOf(tab) === '模板').props.onClick()
  const templates = Panel()
  assert.match(textOf(templates), /模板库还没开放/)
  assert.equal(collect(templates, 'dsd-stage-visual').length, 1)
})

test('模型就绪时：首页不出提示，顶部胶囊显示 provider · model', async () => {
  const status = { ...STATUS, model: { current: { provider: 'deepseek', model: 'v4' } } }
  const { Panel } = await renderPanel({ status })
  const tree = Panel()
  assert.equal(collect(tree, 'dsd-notice').length, 0)
  const chip = collect(tree, 'dsd-chip')[0]
  assert.equal(chip.props['data-on'], 'true')
  assert.match(textOf(chip), /deepseek · v4/)
})
