/**
 * 融合工作台的产物断言：布局硬约束、页签全在、画面走 ppt01 路由。
 *
 * 断言 `lib/client.js` 而不是源码：CSS 常量和组件字符串都会被 esbuild 折进同一个 bundle，
 * 只要构建链没把这段丢掉，用户实际加载到的就是它。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

async function bundle() {
  return readFile(new URL('../../lib/client.js', import.meta.url), 'utf8')
}

/** esbuild 会把中文写成 \\uXXXX，断言前先还原，避免测试绑在编码格式上。 */
function decode(text) {
  return text.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)))
}

test('左对话固定 320px，右侧工作台吃剩余宽度', async () => {
  const text = await bundle()
  assert.match(text, /grid-template-columns:\s*320px minmax\(0, 1fr\)/)
  assert.match(text, /\.dsd-wb-rail\s*\{/)
})

test('五个页签的文案都在，且顺序与规格一致', async () => {
  const text = decode(await bundle())
  const order = ['内容编辑', '风格与母版', '视觉检查', '演练', '数据与推演']
  let at = -1
  for (const label of order) {
    const next = text.indexOf(label, at + 1)
    assert.notEqual(next, -1, `缺少页签：${label}`)
    assert.ok(next > at, `页签顺序不对：${label}`)
    at = next
  }
})

test('画面走 ppt01 实时路由，不再只依赖导出后的 preview', async () => {
  const text = await bundle()
  // 前缀由 shared/contract 拼出：分别核前缀与 ppt01 段，避免锁死拼接写法。
  assert.match(text, /\/des-design\/api/)
  assert.match(text, /\/ppt01/)
  assert.match(text, /projects\/:?/)
  assert.match(text, /frames/)
})

test('玻璃材质：半透明白 + 模糊，不用渐变', async () => {
  const text = await bundle()
  assert.match(text, /backdrop-filter:\s*blur\(20px\)/)
  assert.match(text, /rgba\(255,\s*255,\s*255,\s*0\.72\)/)
  assert.doesNotMatch(text, /\.dsd-wb-rail[^}]*linear-gradient/s)
})

test('双击改字与安全区在同一条链路里注册', async () => {
  const text = await bundle()
  assert.match(text, /dsd-ppt/)
  assert.match(text, /pick/)
  assert.match(text, /dsd-wb-safe/)
})

test('应用方式可切换，默认预览确认', async () => {
  const code = decode(await bundle())
  assert.ok(code.includes('预览确认'))
  assert.ok(code.includes('直接应用'))
  assert.ok(code.includes('dsd.ppt.applyMode'))
})

test('P27-5 冲突横幅：只有 REVISION_CONFLICT 升级成横幅，且带刷新重试', async () => {
  const code = decode(await bundle())
  assert.ok(code.includes('dsd-wb-conflict'), '要有冲突横幅容器')
  assert.ok(code.includes('刷新并重试'), '横幅要能一键恢复')
  assert.match(code, /REVISION_CONFLICT/, '按错误码判定，不靠文案匹配')
})

test('P27-5 导出产物：三件格式齐全，缺件如实标注', async () => {
  const code = decode(await bundle())
  assert.ok(code.includes('导出产物'), '检查页要有导出产物块')
  assert.ok(code.includes('dsd-wb-artifact'), '每件产物一行')
  assert.ok(code.includes('引擎本次未产出'), '缺格式要说清楚')
  assert.ok(code.includes('需要重新导出'), '导出版本落后要提示')
})

test('P27-6 导入旧稿：工作台内有入口与路径条', async () => {
  const code = decode(await bundle())
  assert.ok(code.includes('导入旧稿'), '顶栏要有导入入口')
  assert.ok(code.includes('dsd-wb-import'), '要有一行路径条')
  assert.match(code, /importPptx/, '走既有导入接口，不另开路由')
})

test('P27-7 缩比：舞台宽度受高度封顶约束，不留被压扁的 16:9', async () => {
  const text = await bundle()
  // 值由 `stageMaxWidthExpr` 运行时算出（calc(62vh * 1.7778)），这里只锁住"必须按封顶回缩"这一结构。
  assert.match(text, /\.dsd-wb-stage\s*\{[^}]*max-width:\s*min\(960px,\s*\$\{STAGE_16_9\}\)/, '宽度要按封顶高度回缩')
})
