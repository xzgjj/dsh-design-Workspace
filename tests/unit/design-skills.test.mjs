/**
 * 设计域技能提供方单测（`src/host/conversation/design-skills.ts`）。
 *
 * 用临时目录模拟 `.dsh/skills/design-core` 与歸藏插件布局，验证：
 * 只收白名单、frontmatter 解析、`get()` 读正文、未知技能明确报错、注册失败静默。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createDesignSkillProvider, mountDesignSkills } from '../../lib/design-skills.js'

async function makeSkill(root, segments, body) {
  const dir = join(root, ...segments)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'SKILL.md'), body, 'utf8')
  return dir
}

test('只收白名单目录，解析 name/description 并读取正文', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsd-skill-'))
  const core = await makeSkill(root, ['skills', 'design-core'], '---\nname: design-core\ndescription: 设计核心方法\n---\n# Body\n')
  await makeSkill(root, ['profiles', 'desktop', 'node_modules', 'dsh-guizang-design', 'skills', 'humanizer-zh'], '---\nname: humanizer-zh\ndescription: >\n  去 AI 味\n  改写\n---\n正文\n')
  // 不在白名单的目录不应出现。
  await makeSkill(root, ['skills', 'random-skill'], '---\nname: random-skill\ndescription: x\n---\n')

  const provider = createDesignSkillProvider(root)
  const rows = await provider.list()
  assert.deepEqual(rows.map(row => row.name), ['design-core', 'humanizer-zh'])
  assert.equal(rows[0].locator, core)
  assert.equal(rows[1].description, '去 AI 味 改写')

  const detail = await provider.get(rows[0], {})
  assert.equal(detail.content.includes('# Body'), true)
  await assert.rejects(() => provider.get({ ...rows[0], name: 'nope' }, {}), /unknown design skill/)
})

test('歸藏技能可从任意 profile 探测到，不写死 desktop', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsd-skill-profile-'))
  await makeSkill(root, ['profiles', 'web', 'node_modules', 'dsh-guizang-design', 'skills', 'guizang-page-skill'], '---\nname: guizang-page-skill\ndescription: 网页\n---\n')
  const rows = await createDesignSkillProvider(root).list()
  assert.deepEqual(rows.map(row => row.name), ['guizang-page-skill'])
})

test('目录全缺时返回空列表，不抛错', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsd-skill-empty-'))
  assert.deepEqual(await createDesignSkillProvider(root).list(), [])
})

test('mountDesignSkills 在宿主没有 skills/registerProvider 时返回空注销函数', () => {
  assert.equal(typeof mountDesignSkills({ get: () => undefined })(), 'undefined')
  assert.equal(typeof mountDesignSkills({ get: () => { throw new Error('no ctx') } })(), 'undefined')
})

test('mountDesignSkills 注册工厂并返回注销函数', () => {
  let registered = null
  const dispose = mountDesignSkills({
    get: () => ({
      registerProvider: factory => {
        registered = factory
        return () => {}
      },
    }),
  })
  assert.equal(typeof registered, 'function')
  assert.equal(registered().name, 'des-design')
  assert.equal(typeof dispose, 'function')
})
