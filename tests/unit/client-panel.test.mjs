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
  assert.deepEqual(collect(tree, 'dsd-nav-group-label').map(textOf), ['工作区', '工位'], '组标题走专属类名，避免样式压到胶囊')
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

test('工位页：开始页给新建/打开入口，点新建出共用弹窗', async () => {
  const { Panel } = await renderPanel()
  const nav = collect(Panel(), 'dsd-nav-item')
  nav.find(item => textOf(item) === '演示文稿').props.onClick()
  const stage = Panel()
  const tabs = collect(stage, 'dsd-tab')
  assert.equal(tabs.length, 3)
  assert.match(textOf(stage), /说一句话，先出计划卡/)
  assert.match(textOf(stage), /新建/)
  assert.match(textOf(stage), /打开作品库/)

  const create = collect(stage, 'dsd-btn dsd-btn-primary').find(button => textOf(button) === '新建')
  assert.notEqual(create, undefined, '开始页必须有新建按钮')
  create.props.onClick()
  const dialog = Panel()
  assert.equal(collect(dialog, 'dsd-new-tab').length, 3, 'PPT 新建弹窗三个来源页签')
  assert.match(textOf(dialog), /从蓝图/)
  assert.match(textOf(dialog), /立即生成演示文稿/)

  tabs.find(tab => textOf(tab) === '模板').props.onClick()
  const templates = Panel()
  assert.match(textOf(templates), /模板库还没开放/)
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

const flush = () => new Promise(resolve => setTimeout(resolve, 0))

function sse(frames) {
  return frames.map(frame => `data: ${JSON.stringify(frame)}\n\n`).join("")
}

const TURN = {
  id: "t1",
  threadId: "thr-0123456789ab",
  prompt: "做一份季度复盘 PPT",
  reply: "先按四段结构起草：背景、结果、问题、下一步。",
  activity: [
    { id: "a1", kind: "context", label: "读取工位", status: "done", at: 1 },
    { id: "a2", kind: "tool", label: "deck-core", detail: "12 页", status: "done", at: 2 },
  ],
  stats: { steps: 3, durationMs: 1200, tokensIn: 100, tokensOut: 240, tokensPerSec: 40, cacheHitPercent: 82, contextPercent: 12 },
  plan: { kind: "ppt", title: "季度复盘", outline: ["封面", "结果", "问题", "下一步"], ops: [], model: "deepseek" },
  canceled: false,
  createdAt: 1,
}

async function renderChat({ status = STATUS, frames } = {}) {
  const server = frames ?? [
    { type: "run", item: TURN.activity[0] },
    { type: "delta", text: "先按四段结构起草" },
    { type: "delta", text: "：背景、结果、问题、下一步。" },
    { type: "done", threadId: TURN.threadId, turn: TURN },
  ]
  let captured
  globalThis.window = { __ModuleLoader__: { load: spec => (captured = spec) } }
  globalThis.document = createDocument()
  globalThis.fetch = async url => {
    if (url.includes("/chat/stream")) return { ok: true, status: 200, text: async () => sse(server) }
    if (url.includes("/skills")) return { ok: true, status: 200, json: async () => ({ ok: true, data: { items: [{ name: "deck", label: "演示文稿" }] } }) }
    if (url.includes("/projects")) return { ok: true, status: 200, json: async () => ({ ok: true, data: { items: PROJECTS, nextCursor: null } }) }
    return { ok: true, status: 200, json: async () => ({ ok: true, data: status }) }
  }
  const realSetInterval = globalThis.setInterval
  const realClearInterval = globalThis.clearInterval
  globalThis.setInterval = () => 1
  globalThis.clearInterval = () => {}
  try {
    await import(`${CLIENT_BUNDLE.href}?chat=${Math.random()}`)
    return mountPanel(captured)
  } finally {
    globalThis.setInterval = realSetInterval
    globalThis.clearInterval = realClearInterval
  }
}

test("模型就绪：输入一句后进入对话态，消息、过程与三页签都在", async () => {
  const status = { ...STATUS, model: { current: { provider: "deepseek", model: "v4" } }, capabilities: ["entry", "status", "chat"] }
  const { Panel } = await renderChat({ status })
  await flush()
  const welcome = Panel()
  const input = collect(welcome, "dsd-input")[0]
  input.props.onChange({ target: { value: TURN.prompt } })
  const ready = Panel()
  const send = collect(ready, "dsd-send")[0]
  assert.equal(send.props.disabled, false)
  send.props.onClick()
  await flush()
  await flush()
  const chat = Panel()
  assert.equal(collect(chat, "dsd-typing").length, 0)
  assert.equal(collect(chat, "dsd-tab").length, 3, "对话态首页只保留对话/轨迹/统计")
  assert.deepEqual(collect(chat, "dsd-tab").map(textOf), ["对话", "轨迹", "统计"])
  const messages = collect(chat, "dsd-msg")
  assert.equal(messages.length, 2, "一条用户、一条助手")
  assert.equal(messages[0].props["data-role"], "user")
  assert.match(textOf(messages[1]), /四段结构/)
  assert.equal(collect(chat, "dsd-activity").length, 1)
  assert.equal(collect(chat, "dsd-plan").length, 1)
  assert.match(textOf(chat), /按此开工/)
})

test("轨迹与统计页签读同一份 turns，空态有说明", async () => {
  const status = { ...STATUS, model: { current: { provider: "deepseek", model: "v4" } } }
  const { Panel } = await renderChat({ status })
  await flush()
  collect(Panel(), "dsd-input")[0].props.onChange({ target: { value: TURN.prompt } })
  collect(Panel(), "dsd-send")[0].props.onClick()
  await flush()
  await flush()

  const tabs = collect(Panel(), "dsd-tab")
  tabs.find(tab => textOf(tab) === "统计").props.onClick()
  const stats = Panel()
  assert.equal(collect(stats, "dsd-stat").length, 6)
  assert.match(textOf(stats), /缓存命中/)

  collect(Panel(), "dsd-tab").find(tab => textOf(tab) === "轨迹").props.onClick()
  const trace = Panel()
  assert.equal(collect(trace, "dsd-turn").length, 1)
  assert.equal(collect(trace, "dsd-trail-row").length, 2)
  assert.equal(collect(trace, "dsd-composer").length, 0, "轨迹页不重复输入器")
})

test('设置页：顶部齿轮打开全屏三栏，设计偏好与工具面都在', async () => {
  const status = { ...STATUS, model: { current: { provider: 'deepseek', model: 'v4' } } }
  const { Panel } = await renderChat({ status })
  await flush()
  const gear = collect(Panel(), 'dsd-icon-btn').find(button => textOf(button) === '⚙')
  gear.props.onClick()
  const page = Panel()
  assert.equal(collect(page, 'dsd-set2').length, 1, '设置是全屏页，不是侧抽屉')
  assert.equal(collect(page, 'dsd-set2-tab').length, 3)
  assert.match(textOf(page), /模型助手/)
  assert.equal(collect(page, 'dsd-set2-action').length, 1, '设置页保留清空对话')
  collect(page, 'dsd-set2-action')[0].props.onClick()
  assert.equal(collect(Panel(), 'dsd-set2').length, 0, '清空对话后关闭设置页')

  collect(Panel(), 'dsd-icon-btn').find(button => textOf(button) === '⚙').props.onClick()
  const reopened = Panel()
  collect(reopened, 'dsd-set2-tab').find(tab => textOf(tab) === '设计').props.onClick()
  const design = Panel()
  assert.match(textOf(design), /网页默认风格/)
  assert.match(textOf(design), /默认密度/)

  collect(Panel(), 'dsd-set2-tab').find(tab => textOf(tab) === '模型助手').props.onClick()
  const agent = Panel()
  assert.match(textOf(agent), /工具面/)
  assert.match(textOf(agent), /没有挂任何 mcp__ 工具/)
})

async function renderChatWith(fetchImpl, { status = STATUS } = {}) {
  let captured
  globalThis.window = { __ModuleLoader__: { load: spec => (captured = spec) } }
  globalThis.document = createDocument()
  globalThis.fetch = fetchImpl
  const realSetInterval = globalThis.setInterval
  const realClearInterval = globalThis.clearInterval
  globalThis.setInterval = () => 1
  globalThis.clearInterval = () => {}
  try {
    await import(`${CLIENT_BUNDLE.href}?chat2=${Math.random()}`)
    return mountPanel(captured)
  } finally {
    globalThis.setInterval = realSetInterval
    globalThis.clearInterval = realClearInterval
  }
}

test("发送失败：信封错误码原样落到 dsd-error，输入不受影响", async () => {
  const status = { ...STATUS, model: { current: { provider: "deepseek", model: "v4" } } }
  const { Panel } = await renderChatWith(async url => {
    if (url.includes("/chat/stream")) {
      return { ok: false, status: 403, json: async () => ({ ok: false, error: { code: "MODEL_DENIED", message: "模型未授权" } }) }
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, data: status }) }
  }, { status })
  await flush()
  collect(Panel(), "dsd-input")[0].props.onChange({ target: { value: "做一份 PPT" } })
  collect(Panel(), "dsd-send")[0].props.onClick()
  await flush()
  await flush()
  const failed = Panel()
  assert.equal(collect(failed, "dsd-error")[0].props["data-code"], "MODEL_DENIED")
  assert.match(textOf(failed), /模型未授权/)
  assert.equal(collect(failed, "dsd-typing").length, 0)
  assert.equal(collect(failed, "dsd-input").length, 1, "失败后仍可继续输入")
})

test("技能菜单：加载 /skills，点选后把 /name 写回草稿", async () => {
  const status = { ...STATUS, model: { current: { provider: "deepseek", model: "v4" } } }
  const { Panel } = await renderChatWith(async url => {
    if (url.includes("/skills")) return { ok: true, status: 200, json: async () => ({ ok: true, data: { items: [{ name: "deck", label: "演示文稿" }, { name: "page", label: "网页" }] } }) }
    return { ok: true, status: 200, json: async () => ({ ok: true, data: status }) }
  }, { status })
  await flush()
  const skillButton = collect(Panel(), "dsd-tool").find(button => textOf(button).includes("技能"))
  skillButton.props.onClick()
  const menu = Panel()
  assert.equal(collect(menu, "dsd-menu").length, 1)
  const items = collect(menu, "dsd-menu-item")
  assert.deepEqual(items.map(textOf), ["/deck演示文稿", "/page网页"])
  items[0].props.onClick()
  const drafted = Panel()
  assert.equal(collect(drafted, "dsd-input")[0].props.value, "/deck ")
  assert.equal(collect(drafted, "dsd-menu").length, 0)
})
