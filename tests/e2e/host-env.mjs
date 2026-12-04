/**
 * 端到端环境探测（P31-E）。
 *
 * 引擎与浏览器都是"本机才有的东西"：路径优先读环境变量，其次按用户目录与本机常见
 * 安装位置找一找；找不到就返回 `null`，由调用方跳过并记下原因，而不是把个人路径写死在测试里。
 */
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** 桌面 profile 的默认位置；可用 `DSD_PROFILE_DIR` 指向别处（另一台机器、另一个 profile）。 */
function profileDir() {
  return process.env.DSD_PROFILE_DIR ?? join(homedir(), '.dsh', 'profiles', 'desktop')
}

/**
 * dsh-ppt 引擎根目录。
 *
 * @returns 存在的目录路径；都没有时 `null`。
 */
export function engineRoot() {
  const candidates = [
    process.env.DSD_E2E_ENGINE_ROOT,
    join(profileDir(), 'node_modules', 'dsh-ppt'),
  ].filter(path => typeof path === 'string' && path !== '')
  return candidates.find(path => existsSync(path)) ?? null
}

/**
 * Edge 可执行文件（headless 用）。
 *
 * @returns 存在的可执行路径；都没有时 `null`。
 */
export function edgePath() {
  const candidates = [
    process.env.DSD_E2E_EDGE,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/microsoft-edge',
  ].filter(path => typeof path === 'string' && path !== '')
  return candidates.find(path => existsSync(path)) ?? null
}
