/**
 * PPT 候选帧 id 白名单单测（P32-S1）。
 *
 * frameId 会直接参与 `frames/<id>.json` 的拼接与 `rm`，形状必须由契约单点把关；
 * 这里钉住"只认 frm- + 8..32 位小写字母数字"，避免哪天放宽成任意字符串。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { FRAME_ID_PATTERN } from '../../lib/host/index.js'

test('接受服务自己生成的形状', () => {
  assert.equal(FRAME_ID_PATTERN.test('frm-0123456789ab'), true)
  assert.equal(FRAME_ID_PATTERN.test('frm-abcdefgh'), true)
  assert.equal(FRAME_ID_PATTERN.test(`frm-${'a'.repeat(32)}`), true)
})

test('拒绝路径穿越、绝对路径与大小写变体', () => {
  for (const bad of [
    'frm-../../project',
    '../frm-0123456789ab',
    'frm-0123456789AB',
    'FRM-0123456789ab',
    'frm-',
    'frm-abc',
    `frm-${'a'.repeat(33)}`,
    'frm-0123 4567',
    'frm-0123456789ab.json',
  ]) {
    assert.equal(FRAME_ID_PATTERN.test(bad), false, bad)
  }
})
