/**
 * 工位版式档案（P18-2）：四个工位各有独立比例，PPT 按截图蓝线定 7:3。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { stationProfile } from '../../lib/station-profile.js'

test('PPT 左对话右新建约为 7:3，且四工位比例互不复制', () => {
  const ppt = stationProfile('ppt')
  assert.match(ppt.columns, /7fr/)
  assert.match(ppt.columns, /3fr/)
  assert.equal(ppt.maxWidth, 'none')
  assert.equal(ppt.rail, 'side')
  assert.notDeepEqual(stationProfile('page').columns, ppt.columns)
  assert.notEqual(stationProfile('page').maxWidth, stationProfile('card').maxWidth)
  assert.notEqual(stationProfile('card').maxWidth, stationProfile('text').maxWidth)
})

test('网页/卡片/文字去掉右栏，单列居中；对话都停靠底部', () => {
  for (const kind of ['page', 'card', 'text']) {
    const profile = stationProfile(kind)
    assert.equal(profile.rail, 'none', `${kind} 不应再有新建作品栏`)
    assert.equal(profile.columns, 'minmax(0, 1fr)', `${kind} 只保留对话一列`)
    assert.equal(profile.chatDock, 'bottom')
    assert.equal(profile.workspaceKey, kind)
  }
  assert.equal(stationProfile('ppt').chatDock, 'bottom')
})
