/**
 * 对话页样式的分片顺序（P36）。
 *
 * CSS 只能顺序拼接：后写的规则覆盖前面的。样式按 400 行门限拆成三片后，
 * 顺序一旦被调换，视觉层叠就会悄悄变化。
 *
 * 断言用"每片独有的一条规则"在产物里的位置，而不是分节注释——打包会去掉注释，
 * 拿注释定位会在构建后误报。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const BUNDLE = fileURLToPath(new URL('../../lib/client.js', import.meta.url))

/** 三片的代表性规则，按拼接顺序：欢迎态 → 输入器 → 工作区面板。 */
const MARKERS = [
  '.dsdc-root[data-mode="welcome"]',
  '.dsdc-composer {',
  '.dsdc-ws-search {',
]

test('三片按顺序拼进产物', () => {
  const css = readFileSync(BUNDLE, 'utf8')
  const positions = MARKERS.map(marker => css.indexOf(marker))
  for (const [index, position] of positions.entries()) {
    assert.notEqual(position, -1, `产物里缺少 ${MARKERS[index]}`)
  }
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, '分片顺序被打乱')
})

test('每片都带自己的规则，没有被拆成空片', () => {
  const css = readFileSync(BUNDLE, 'utf8')
  // 每片至少两条独有选择器；只数出现次数，避免把规则正文写进测试。
  for (const prefix of ['.dsdc-welcome', '.dsdc-chain', '.dsdc-ws-']) {
    const count = (css.match(new RegExp(prefix.replace(/[.]/g, '\\.'), 'g')) ?? []).length
    assert.ok(count >= 2, `${prefix} 在产物里过少（${count}）`)
  }
})
