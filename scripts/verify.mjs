/**
 * 交付自检（verify）：不跑测试，只核对"装到桌面后能不能被加载"。
 *
 * 检查项都是曾经真实断过的链路：包入口、patch 行、locale meta、图标、
 * 构建产物里的 API 前缀与槽位名。任何一项缺失都说明用户会看到空面板。
 */
import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { finish, readJson, readText, rel, ROOT } from './ci/lib/common.mjs'

const issues = []
const notes = []

function requireFile(path, label) {
  const full = join(ROOT, path)
  if (!existsSync(full) || statSync(full).size === 0) {
    issues.push(`${label} 缺失或为空：${path}`)
    return ''
  }
  return readText(full)
}

const pkg = readJson(join(ROOT, 'package.json'))
if (!pkg) issues.push('package.json 读取失败')
if (pkg?.name !== 'des-design') issues.push('package.name 必须是 des-design')
if (pkg?.main !== 'lib/host/index.js') issues.push('package.main 必须指向 lib/host/index.js')

const exportsMap = pkg?.exports ?? {}
for (const key of ['.', './client']) {
  if (!exportsMap[key]) issues.push(`package.exports 缺少 ${key}`)
}
for (const [key, value] of Object.entries(exportsMap)) {
  if (String(value).startsWith('./lib/') && !existsSync(join(ROOT, String(value)))) {
    issues.push(`exports[${key}] 指向不存在的文件：${value}`)
  }
}

const patch = requireFile('cordis.patch.yml', 'cordis.patch.yml')
if (patch && !/id:\s*['"]?des-design['"]?/m.test(patch)) issues.push('patch 行缺少 id: des-design')
if (patch && !/name:\s*['"]?des-design['"]?/m.test(patch)) issues.push('patch 行缺少 name: des-design')

const zh = readJson(join(ROOT, 'locale/zh.json'), {})
if (!zh?.meta?.title) issues.push('locale/zh.json 缺少 meta.title')
if (!zh?.meta?.description) issues.push('locale/zh.json 缺少 meta.description')
const en = readJson(join(ROOT, 'locale/en.json'), {})
if (!en?.meta?.title) issues.push('locale/en.json 缺少 meta.title')

const icon = requireFile('icon.svg', 'icon.svg')
if (icon) {
  if (!/viewBox="0 0 64 64"/.test(icon)) issues.push('icon.svg 画布必须是 64×64')
  if (!/role="img"/.test(icon)) issues.push('icon.svg 需要 role="img" 与 aria-label')
}

const host = requireFile('lib/host/index.js', 'Host 构建产物')
const client = requireFile('lib/client.js', 'Client 构建产物')
requireFile('lib/canvas.js', '画布引擎产物（P8）')
requireFile('lib/canvas.css', '画布样式产物（P8）')
requireFile('lib/skill-catalog.js', '技能目录产物（P20）')
requireFile('lib/conversation-draft-store.js', '工位草稿仓储产物（P20）')
requireFile('lib/conversation-live.js', '流式实时回合产物（P21）')
requireFile('lib/conversation-inline-view.js', '工位回合渲染产物（P21）')
requireFile('lib/sse-response.js', 'SSE 保活产物（P21）')
if (host && !host.includes('/des-design/api')) issues.push('Host 产物缺少 API 前缀')
if (host && !host.includes('agentPresets')) issues.push('Host 产物缺少 preset 挂载入口（技能不会生效）')
if (host && !host.includes('keep-alive')) issues.push('Host 产物缺少 SSE 保活注释帧（长工具回合可能被掐断）')
if (host && !host.includes('pinned')) issues.push('Host 产物缺少技能 pinned 标记（置顶不会生效）')
if (client && !client.includes('sidebar.panellist')) issues.push('Client 产物缺少左栏槽位')
if (client && !client.includes('dsd-root')) issues.push('Client 产物缺少页面根节点样式')
if (client && !client.includes('conversation=')) issues.push('Client 产物缺少 /skills 会话参数')
if (client && !client.includes('station=')) issues.push('Client 产物缺少 /skills station 参数（置顶不会生效）')
if (client && !client.includes('dsdc-live-hint')) issues.push('Client 产物缺少运行期提示行（工位会再次“无反馈”）')
if (client && !client.includes('data-pinned')) issues.push('Client 产物缺少技能置顶标记（菜单会退回到无置顶）')
if (client && client.includes('/guizang-page-skill ')) issues.push('Client 产物仍硬编码技能插入（应改为 /skills 目录）')

notes.push(`入口：${rel(join(ROOT, String(pkg?.main ?? '')))}`)
notes.push(`版本：${pkg?.version ?? '?'}`)

finish('verify', {
  ok: issues.length === 0,
  summary: issues.length === 0 ? ['交付清单完整，可被桌面加载'] : ['交付清单存在缺口'],
  issues,
  notes,
})
