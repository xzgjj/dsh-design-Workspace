/**
 * 画布 bundle 的上游缺陷修正（F 系列）回归测试。
 *
 * 上游 dsh-drawai 0.4.9 的 `client/client.js` 在新建面板里把 `nameInputRef`
 * 写成了 `setNameInputRef`：ESM 严格模式下点「文件 → 新建画布…」立刻
 * `ReferenceError`，`suggest` 探名短路，用户看到的就是"点了没反应"。
 *
 * vendor 源码逐字节不动（`tests/ci/vendor-drawai.test.mjs` 守着），所以修正只能落在
 * `scripts/vendor-drawai/build-canvas.mjs` 的装配层。这里直接对着**产物**断言：
 * 产物里不能再有那个未声明标识符，而且真正的 ref 赋值必须在。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

const BUNDLE = 'lib/canvas-drawai.js'

test('产物里没有 setNameInputRef：新建画布不会再抛 ReferenceError', async () => {
  const text = await readFile(BUNDLE, 'utf8')
  assert.equal(text.includes('setNameInputRef'), false, '装配层的 F-1 修正没生效')
  assert.ok(text.includes('nameInputRef.current = null'), '新建面板的 ref 复位语句缺失')
  // esbuild 会把 `React` 重命名成 `React2`，所以只钉"声明了这个 ref"。
  assert.match(text, /const nameInputRef = React\d*\.useRef\(null\)/, 'ref 声明缺失')
  assert.ok(text.includes('async function openNewCanvasPanel'), '新建面板入口缺失')
})

test('装配层保留"命中次数"守卫：上游改结构时构建必须失败', async () => {
  const script = await readFile('scripts/vendor-drawai/build-canvas.mjs', 'utf8')
  assert.ok(script.includes("id: 'F-1'"), 'F-1 修正条目被删了')
  assert.ok(script.includes('applyVendorFixes'), '修正应用函数被删了')
  assert.ok(script.includes('命中 ${hits} 次'), '命中次数断言被删了')
})
