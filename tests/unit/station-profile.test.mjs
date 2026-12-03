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
  assert.notDeepEqual(stationProfile('page').columns, ppt.columns)
  assert.notDeepEqual(stationProfile('page').columns, stationProfile('card').columns)
})

test('四个工位都让对话停靠底部，并绑定各自工作区', () => {
  for (const kind of ['ppt', 'page', 'card', 'text']) {
    const profile = stationProfile(kind)
    assert.equal(profile.chatDock, 'bottom')
    assert.equal(profile.workspaceKey, kind)
  }
})
