/**
 * 技能目录单测（`src/host/conversation/skills.ts`）。
 *
 * 锁 DSH `skill/list` 的三条语义：只列用户可调用、按 `cwd` 读取、`complete`
 * 原样透传；再锁设计白名单与去重，防止菜单回到“名字子串猜技能”。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { DESIGN_SKILL_NAMES, listDesignSkills, stationOf, toSkillOption } from '../../lib/skill-catalog.js'

function hostWith(service) {
  return { get: name => (name === 'skills' ? service : undefined) }
}

test('只收用户可调用技能：model-only 收、user=false 丢、白名单外丢', () => {
  assert.deepEqual(
    toSkillOption({
      name: 'design-core',
      description: '  核心\n方法  ',
      invocation: { userInvocable: true, modelInvocable: false },
    }),
    { name: 'design-core', label: 'design-core', description: '核心 方法', modelInvocable: false },
  )
  assert.equal(toSkillOption({ name: 'design-core', invocation: { userInvocable: false } }), null)
  assert.equal(toSkillOption({ name: 'office-pptx' }), null)
})

test('snapshot 透传 cwd，保留 complete=false，去重并按白名单顺序排列', async () => {
  const calls = []
  const service = {
    snapshot: async options => {
      calls.push(options)
      return {
        complete: false,
        skills: [
          { name: 'dsh-ppt', description: '演示文稿' },
          { name: 'guizang-page-skill', description: '网页' },
          { name: 'dsh-ppt', description: '重复' },
          { name: 'random-tool' },
        ],
      }
    },
  }
  const catalog = await listDesignSkills(hostWith(service), { cwd: 'D:\\work' })
  assert.deepEqual(calls, [{ cwd: 'D:\\work' }])
  assert.deepEqual(catalog.items.map(item => item.name), ['guizang-page-skill', 'dsh-ppt'])
  assert.equal(catalog.items[1].description, '演示文稿')
  assert.equal(catalog.complete, false)
})

test('没有 snapshot 时退回 list，并视为完整目录', async () => {
  const service = { list: async () => ['design-core', 'web-design'] }
  const catalog = await listDesignSkills(hostWith(service))
  assert.deepEqual(catalog.items.map(item => item.name), ['design-core', 'web-design'])
  assert.equal(catalog.complete, true)
})

test('宿主缺失或 provider 抛错时返回不完整空目录，不抛到路由', async () => {
  assert.deepEqual(await listDesignSkills({ get: () => undefined }), { items: [], complete: false })
  const broken = { snapshot: async () => { throw new Error('provider failed') } }
  assert.deepEqual(await listDesignSkills(hostWith(broken)), { items: [], complete: false })
})

test('白名单是显式名称，不是子串匹配', () => {
  assert.ok(DESIGN_SKILL_NAMES.includes('dsh-ppt'))
  assert.equal(DESIGN_SKILL_NAMES.includes('office-pptx'), false)
  assert.equal(DESIGN_SKILL_NAMES.some(name => name.includes('page')), true)
})

test('按落点置顶：本工位技能排第一并带 pinned，缺的技能不占位', async () => {
  const service = {
    snapshot: async () => ({
      complete: true,
      skills: [
        { name: 'dsh-ppt', description: '演示文稿' },
        { name: 'guizang-page-skill', description: '网页' },
        { name: 'design-core', description: '核心' },
        { name: 'humanizer-zh', description: '人味' },
      ],
    }),
  }
  const page = await listDesignSkills(hostWith(service), { station: 'page' })
  assert.deepEqual(page.items.map(item => item.name), ['guizang-page-skill', 'design-core', 'humanizer-zh', 'dsh-ppt'])
  assert.equal(page.items[0].pinned, true)
  assert.equal(page.items[1].pinned, undefined)

  const text = await listDesignSkills(hostWith(service), { station: 'text' })
  assert.deepEqual(text.items.map(item => item.name), ['humanizer-zh', 'design-core', 'guizang-page-skill', 'dsh-ppt'])
  assert.equal(text.items[0].pinned, true)

  const ppt = await listDesignSkills(hostWith(service), { station: 'ppt' })
  assert.deepEqual(ppt.items.map(item => item.name), ['dsh-ppt', 'design-core', 'guizang-page-skill', 'humanizer-zh'])
  assert.equal(ppt.items[0].pinned, true)
})

test('非法或缺失落点不置顶，顺序回到白名单', async () => {
  const service = { list: async () => ['dsh-ppt', 'design-core', 'guizang-page-skill'] }
  const fallback = await listDesignSkills(hostWith(service), { station: 'nope' })
  assert.deepEqual(fallback.items.map(item => item.name), ['design-core', 'guizang-page-skill', 'dsh-ppt'])
  assert.equal(fallback.items.some(item => item.pinned === true), false)
  assert.deepEqual(stationOf('page'), 'page')
  assert.equal(stationOf('home'), undefined)
})
