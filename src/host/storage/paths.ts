/**
 * 路径守卫：所有落盘路径必须先过这里。
 *
 * 拒绝 UNC（`\\\\server\\share`）、设备命名空间（`\\\\?\\`、`\\\\.\\`）、
 * 绝对路径既不是白名单根、以及任何 `..` 越界。校验失败抛 `BAD_REQUEST`，
 * 路由层负责转成信封，底层不吞错。
 */

import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'

import { DesDesignError } from '../errors.js'
import { PROJECT_ID_PATTERN } from '../../shared/contract.js'

const WIN_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i

/** 相对路径是否可以直接拼到白名单根下。 */
export function isSafeRelativePath(value: string): boolean {
  if (value === '' || value.includes('\0')) return false
  if (/^[\\/]/.test(value)) return false
  if (/^[a-zA-Z]:/.test(value)) return false
  if (value.startsWith('\\\\') || value.startsWith('//')) return false
  return !value.split(/[\\/]/).some(part => part === '..' || part === '')
}

/**
 * 解析白名单根下的相对路径。
 *
 * @param root - 白名单根（绝对路径）。
 * @param parts - 相对片段，逐段拼接。
 * @throws DesDesignError BAD_REQUEST 当路径越界或指向设备命名空间。
 */
export function resolveInside(root: string, ...parts: string[]): string {
  const rel = parts.join('/')
  if (!isSafeRelativePath(rel)) throw new DesDesignError('BAD_REQUEST', `路径不合法：${rel}`)
  const base = resolve(root)
  const target = resolve(base, rel)
  const diff = relative(base, target)
  if (diff.startsWith('..') || isAbsolute(diff)) throw new DesDesignError('BAD_REQUEST', `路径越界：${rel}`)
  return target
}

/** 校验既有路径的真实位置仍在白名单内（软链不能把写入带出去）。 */
function assertExistingInside(root: string, target: string): string {
  const base = realpathSync(resolve(root))
  const real = realpathSync(target)
  const diff = relative(base, real)
  if (diff.startsWith('..') || isAbsolute(diff)) throw new DesDesignError('BAD_REQUEST', `真实路径越界：${target}`)
  return real
}

/** 若路径已存在则校验真实位置，不存在则校验最近的已存在祖先。 */
export function ensureInside(root: string, target: string): string {
  const base = resolve(root)
  let probe = resolve(target)
  while (!existsSync(probe)) {
    const parent = resolve(probe, '..')
    if (parent === probe) break
    probe = parent
  }
  if (probe !== base) assertExistingInside(root, probe)
  return resolveInside(root, relative(base, resolve(target)))
}

/**
 * 清洗导出/上传文件名。
 *
 * @param name - 用户提供的名字。
 * @param fallback - 清洗后为空时的兜底名。
 */
export function safeFileName(name: string, fallback = 'untitled'): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/[\u0000-\u001f]/g, '')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 120)
  if (cleaned === '' || WIN_RESERVED.test(cleaned)) return fallback
  return cleaned
}

/**
 * 把 id 拼成工程目录；id 只允许小写字母、数字与连字符。
 *
 * 若工程在创建时选了自定义保存根，`projects/<id>/.root` 会记下那个根；
 * 这里同步读回，保证仓储、导出与页面资源路由拿到同一位置。
 */
export function projectPath(root: string, id: string): string {
  if (!PROJECT_ID_PATTERN.test(id)) throw new DesDesignError('BAD_REQUEST', `工程 id 不合法：${id}`)
  const local = join(root, 'projects', id)
  const marker = join(local, '.root')
  if (!existsSync(marker)) return local
  try {
    const target = readFileSync(marker, 'utf8').trim()
    if (target !== '' && isAbsolute(target) && resolve(target) !== resolve(root)) {
      return join(target, 'projects', id)
    }
  } catch {
    // 标记损坏时退回默认目录；工程本身仍按默认路径查找，不静默写到别处。
  }
  return local
}

/** 工程是否配置了自定义保存根（标记文件内容）。 */
export function projectRootOf(dataDir: string, id: string): string | null {
  if (!PROJECT_ID_PATTERN.test(id)) throw new DesDesignError('BAD_REQUEST', `工程 id 不合法：${id}`)
  const marker = join(dataDir, 'projects', id, '.root')
  if (!existsSync(marker)) return null
  try {
    const target = readFileSync(marker, 'utf8').trim()
    return target !== '' && isAbsolute(target) ? resolve(target) : null
  } catch {
    return null
  }
}

