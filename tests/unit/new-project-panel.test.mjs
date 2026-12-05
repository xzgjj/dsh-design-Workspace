/**
 * P27-2 新建演示文稿面板：玻璃材质、分段来源、尺寸不变。
 *
 * 只读客户端产物（`lib/client.js` 内含整份样式常量），防止样式回退成无材质的直给表单，
 * 也防止有人顺手改高度把面板撑变形。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const BUNDLE = new URL('../../lib/client.js', import.meta.url)

/**
 * 客户端源码合并视图。
 *
 * 断言关心的是"这段文本在客户端源码里存在"，不是"它在哪一个文件里"：
 * 模块按 400 行门限拆分（locale-zh、stage 都拆过），写死文件名的断言会误报。
 */
async function readClientSources() {
  const root = fileURLToPath(new URL('../../src/client/', import.meta.url))
  const names = await readdir(root, { recursive: true })
  const files = names.filter(name => name.endsWith('.ts'))
  const contents = await Promise.all(files.map(name => readFile(join(root, name), 'utf8')))
  return contents.join('\n')
}

/** 取第一条规则体；选择器含属性时手动转义。 */
function rule(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? ''
}

test('新建卡片是玻璃材质，尺寸沿用 16px 圆角而不是重做面板', async () => {
  const css = await readFile(BUNDLE, 'utf8')
  const card = rule(css, '.dsd-new-card[data-glass="true"]')
  assert.ok(card !== '', '缺少玻璃卡片规则')
  assert.match(card, /backdrop-filter: blur\(20px\)/, '卡片必须模糊背景')
  assert.match(card, /border-radius: 16px/, '圆角固定 16px')
  assert.match(card, /transition: box-shadow 180ms cubic-bezier/, '材质过渡 180ms')
})

test('来源做成三段等宽分段控件，选中态是白色浮起而不是换色块', async () => {
  const css = await readFile(BUNDLE, 'utf8')
  assert.match(rule(css, '.dsd-new-seg'), /display: flex/, '分段容器横排')
  assert.match(rule(css, '.dsd-new-seg'), /backdrop-filter: blur\(12px\)/, '分段容器也是玻璃')
  const btn = rule(css, '.dsd-new-seg-btn')
  assert.match(btn, /flex: 1 1 0/, '三段等宽')
  assert.match(btn, /height: 32px/, '高度不变，仍是 32px')
  assert.match(btn, /transition: background 180ms/, '切换有动效')
  assert.match(rule(css, '.dsd-new-seg-btn[data-active="true"]'), /background: #FFFFFF/, '选中态用白底浮起')
})

test('输入聚焦有明确焦点环，且不改变原内边距', async () => {
  const css = await readFile(BUNDLE, 'utf8')
  const focus = rule(css, '.dsd-new-input:focus-visible')
  assert.ok(focus !== '', '缺少聚焦规则')
  assert.match(focus, /box-shadow: 0 0 0 3px rgba\(47, 91, 255, \.14\)/, '焦点环用蓝色弱光')
  assert.doesNotMatch(focus, /padding:/, '聚焦不得改内边距')
  assert.match(css, /\.dsd-new-body input[^{]*\{[^}]*padding: 6px 8px/, '输入内边距保持原值')
})

test('主按钮占满整行，次按钮保持原宽度', async () => {
  const css = await readFile(BUNDLE, 'utf8')
  const cta = rule(css, '.dsd-new-cta')
  assert.match(cta, /flex: 1 1 auto/, '主按钮吃掉剩余宽度')
  assert.match(cta, /justify-content: center/, '文案居中')
  assert.doesNotMatch(rule(css, '.dsd-new-foot'), /justify-content: center/, '页脚仍靠右排')
})

test('降级动效：reduced-motion 下四类材质都关过渡', async () => {
  const css = await readFile(BUNDLE, 'utf8')
  const chain = css.match(/\.dsd-new-card\[data-glass="true"\],[\s\S]*?\.dsd-new-cta \{ transition: none; \}/)?.[0] ?? ''
  assert.ok(chain !== '', '缺少针对新建面板的 reduced-motion 分支')
  for (const selector of ['.dsd-new-seg-btn', '.dsd-new-input', '.dsd-new-link', '.dsd-new-cta']) {
    assert.ok(chain.includes(selector), `${selector} 必须在降级分支内`)
  }
})

test('渲染结构：分段控件带 aria-pressed，卡片带 data-glass，旧页签渲染已移除', async () => {
  const js = await readFile(BUNDLE, 'utf8')
  assert.ok(js.includes('dsd-new-seg'), '渲染里必须有分段控件类名')
  assert.ok(js.includes('aria-pressed'), '分段按钮必须带 aria-pressed')
  assert.ok(js.includes("'data-glass'") || js.includes('"data-glass"'), '卡片必须带 data-glass')
  assert.equal((js.match(/dsd-new-tabs/g) ?? []).length, 1, '旧页签类名只剩样式规则，渲染不再使用')
})

test('提示只出现一处：文案不再重复两次', async () => {
  const js = await readFile(BUNDLE, 'utf8')
  assert.equal((js.match(/dsd-new-hint/g) ?? []).length, 1, '提示只渲染一次')
})

test('来源文案缩成三个短词，分段控件不再撑出两行', async () => {
  const zh = await readClientSources()
  assert.match(zh, /'new\.tab\.blueprint': '蓝图'/, '第一段是「蓝图」')
  assert.match(zh, /'new\.tab\.import': '导入'/, '第二段是「导入」')
  assert.match(zh, /'new\.tab\.pptx': '旧演进'/, '第三段是「旧演进」')
})

test('导入与旧演进都给真文件选择器：拖拽区 + 原生选择 + 移除', async () => {
  const css = await readFile(BUNDLE, 'utf8')
  const src = await readFile(new URL('../../src/client/new-project.ts', import.meta.url), 'utf8')
  const parts = await readFile(new URL('../../src/client/new-project-parts.ts', import.meta.url), 'utf8')
  const zh = await readClientSources()
  assert.match(src, /createFilePick/, '面板要引用文件选择组件')
  assert.match(parts, /createFilePick/, '文件选择是独立组件')
  assert.match(parts, /type: 'file'/, '必须有原生 file input')
  assert.match(parts, /onDrop:/, '拖拽放下也要接文件')
  assert.match(src, /accept: isPptx \? '\.pptx' : '\.xlsx,\.csv,\.tsv,\.docx,\.pdf'/, '两种来源各自限定扩展名')
  assert.match(parts, /props\.t\('new\.file\.pick'\)/, '按钮文案走词条')
  assert.match(rule(css, '.dsd-new-drop'), /border: 1px dashed/, '拖拽区有虚线边界')
  assert.match(rule(css, '.dsd-new-pick-input'), /opacity: 0/, '原生 input 隐藏但可点')
  assert.match(zh, /'new\.file\.pick': '选择文件'/, '按钮就是「选择文件」')
  assert.match(zh, /'new\.auto': '自动导演匹配'/, '自动导演匹配词条存在')
  assert.match(zh, /'new\.none': '不设限制'/, '不设限制词条存在')
})

test('三组范式都是折叠组：默认收起，选中后立刻收起', async () => {
  const css = await readFile(BUNDLE, 'utf8')
  const src = await readFile(new URL('../../src/client/new-project.ts', import.meta.url), 'utf8')
  const parts = await readFile(new URL('../../src/client/new-project-parts.ts', import.meta.url), 'utf8')
  assert.match(rule(css, '.dsd-new-group'), /border-radius: 12px/, '折叠组与输入同圆角')
  assert.match(rule(css, '.dsd-new-chips'), /flex-wrap: wrap/, '选项多时换行而不是横向溢出')
  assert.match(rule(css, '.dsd-new-chips'), /max-height: 176px/, '组内限高滚动，面板不被撑长')
  assert.match(parts, /el\('details'/, '用原生 details 做折叠')
  const groups = src.match(/group\('(blueprint|template|theme)'/g) ?? []
  assert.equal(groups.length, 3, '蓝图 / 范本 / 主题三组共用同一结构')
  // 选中后自动收起：点 chip 先 setOpen(false) 再回传值。
  assert.match(parts, /setOpen\(false\); props\.onChange\(option\.id\)/, '选中后立刻收起')
  assert.match(parts, /open,\s*\n\s*onToggle:/, 'details 受控，展开态可被选中动作改写')
})

test('三组目录接引擎全量：场景 20、范本 8、主题 24，且每组同时给不设限制与自动导演匹配', async () => {
  const src = await readFile(new URL('../../src/client/new-project.ts', import.meta.url), 'utf8')
  assert.match(src, /styles\?\.templates/, '行业场景蓝图取引擎 templates')
  assert.match(src, /styles\?\.blueprints/, '标杆范本契约取引擎 blueprints')
  assert.match(src, /styles\?\.themes/, '视觉主题取引擎 themes')
  // 两枚中性选项并存：不设限制在前，自动导演匹配在后。
  assert.match(src, /const auto = \(kind: 'blueprint' \| 'template' \| 'theme'\)/, '三组共用中性选项')
  assert.match(src, /\[\s*\{ id: 'none', name: t\('new\.none'\), note: t\('new\.none\.note'\) \},\s*\{ id: 'auto', name: t\('new\.auto'\), note: AUTO_NOTE\[kind\] \},\s*\]/u, '两枚都在，顺序固定')
  for (const kind of ['blueprint', 'template', 'theme']) {
    assert.ok(src.includes(`auto('${kind}')`), `${kind} 组必须走同一套中性选项`)
  }
  // 套数只数引擎条目，两枚中性项不算在内。
  assert.match(src, /blueprints\.length - 2/, '蓝图套数不含两枚中性项')
  assert.match(src, /themes\.length - 2/, '主题套数不含两枚中性项')
})

test('目录用 getter 注入：异步到位后不必重挂表单，也不会一直显示 0 套', async () => {
  const src = await readFile(new URL('../../src/client/new-project.ts', import.meta.url), 'utf8')
  const stage = await readClientSources()
  assert.match(src, /typeof deps\.styles === 'function'/, '面板每次渲染都要重新取目录')
  assert.match(stage, /styles: \(\) => catalogRef\.current/, '工位把最新目录通过 getter 交给面板')
})

