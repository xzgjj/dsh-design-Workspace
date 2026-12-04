/**
 * 网页智能体工具（P28）：工作区围栏、三个工具的输入输出与错误出口。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'

import { projectIdOf, registerPageTools } from '../../lib/page-tools.js'

function scope() {
  const tools = []
  return {
    tools,
    toolsApi: { register: definition => { tools.push(definition) } },
  }
}

const DATA = join('C:', 'dsd-data')

function fakeStation() {
  const calls = []
  return {
    calls,
    station: {
      readPage: async id => ({ available: true, html: '<html>old</html>', revision: 3, id }),
      writePage: async (id, html) => { calls.push(['write', id, html]); return { ok: true, revision: 4, files: ['page.html'] } },
      generatePage: async (id, brief) => { calls.push(['generate', id, brief]); return { ok: true, revision: 5, files: ['page.html'], primary: join(DATA, 'projects', id, 'exports', 'page.html'), degraded: [] } },
    },
  }
}

function mounted(projectId = 'des-abcdef12') {
  const projectDir = join(DATA, 'projects', projectId)
  const fake = fakeStation()
  const bag = scope()
  registerPageTools({ tools: bag.toolsApi }, { dataDir: DATA, station: fake.station, projectDir })
  const byName = name => bag.tools.find(tool => tool.name === name)
  return { ...fake, bag, byName }
}

test('只接受 <dataDir>/projects/<id> 作为当前工程，其它目录不挂工具', () => {
  const good = join(DATA, 'projects', 'des-abcdef12')
  assert.equal(projectIdOf(DATA, good), 'des-abcdef12')
  assert.equal(projectIdOf(DATA, join(DATA, 'projects', 'des-abcdef12', 'exports')), null)
  assert.equal(projectIdOf(DATA, join(DATA, 'other', 'des-abcdef12')), null)
  const bag = scope()
  registerPageTools({ tools: bag.toolsApi }, { dataDir: DATA, station: fakeStation().station, projectDir: join(DATA, 'projects', 'des-abcdef12', 'exports') })
  assert.equal(bag.tools.length, 0)
})

test('三个工具都注册，读/写/生成走当前工程 id', async () => {
  const { byName, calls } = mounted('des-abcdef12')
  assert.deepEqual(byName('web_page_read') && byName('web_page_update') && byName('web_page_generate') ? ['read', 'update', 'generate'] : [], ['read', 'update', 'generate'])
  const read = JSON.parse(await byName('web_page_read').execute({}))
  assert.equal(read.revision, 3)
  assert.match(read.html, /old/)
  const written = JSON.parse(await byName('web_page_update').execute({ html: '<!doctype html><html>new</html>' }))
  assert.equal(written.revision, 4)
  assert.deepEqual(calls[0], ['write', 'des-abcdef12', '<!doctype html><html>new</html>'])
  const made = JSON.parse(await byName('web_page_generate').execute({ goal: '做一个落地页', styleId: 'swiss' }))
  assert.equal(made.revision, 5)
  assert.equal(made.primary, 'page.html')
  assert.deepEqual(calls[1], ['generate', 'des-abcdef12', { goal: '做一个落地页', styleId: 'swiss' }])
})

test('非法 HTML 与空内容不进入写盘；错误以 JSON 返回不抛', async () => {
  const { byName, calls } = mounted()
  const bad = JSON.parse(await byName('web_page_update').execute({ html: 'https://example.com' }))
  assert.equal(bad.error, 'BAD_HTML')
  assert.equal(calls.length, 0)
  const missing = JSON.parse(await byName('web_page_update').execute({}))
  assert.equal(missing.error, 'BAD_HTML')
})
