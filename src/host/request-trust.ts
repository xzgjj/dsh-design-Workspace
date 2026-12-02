/**
 * `/des-design/api/*` 的浏览器信任栅栏。
 *
 * 与 DSH 自己对 `/api` 的策略一致：只接受 loopback Host，拒绝 `cross-site`
 * 取源请求；带 Origin 时必须与 Host 同源；拒绝 `Origin: null`（沙箱 iframe /
 * file:）。DSH 的 web server 自身没有鉴权，这层栅栏是"任意网页不能驱动本地
 * 能力"的最低保障。
 *
 * 两条通道的差别：`webServer` 自建路由必须校验 Host；`connection.fetch`
 * 由宿主注入，已继承宿主鉴权，可能没有 Host 头，此时 `requireLoopbackHost`
 * 传 false，但仍拒绝跨站与 `Origin: null`。
 */

import type { IncomingHttpHeaders } from 'node:http'

export interface TrustRequest {
  headers: IncomingHttpHeaders
}

export interface TrustOptions {
  /** 是否要求 Host 必须是回环地址；`connection.fetch` 通道传 false。 */
  requireLoopbackHost?: boolean
}

/** WHATWG hostname 是否属于本机回环。 */
export function isLoopbackHostname(hostname: string): boolean {
  if (hostname === 'localhost' || hostname === '[::1]') return true
  const parts = hostname.split('.')
  return (
    parts.length === 4 &&
    parts[0] === '127' &&
    parts.every(part => /^\d{1,3}$/.test(part) && Number(part) <= 255)
  )
}

function header(headers: IncomingHttpHeaders, name: string): string | undefined {
  const value = headers[name]
  return typeof value === 'string' ? value : undefined
}

function parseHttpUrl(value: string): URL | undefined {
  try {
    return new URL(value)
  } catch {
    return undefined
  }
}

function parseAuthority(authority: string): URL | undefined {
  return parseHttpUrl(`http://${authority}`)
}

function hasTrustedHost(get: (name: string) => string | undefined, required: boolean): boolean {
  if (!required) return true
  const host = get('host')
  if (host === undefined) return false
  const hostUrl = parseAuthority(host)
  return hostUrl !== undefined && isLoopbackHostname(hostUrl.hostname)
}

function isSameOrigin(get: (name: string) => string | undefined, origin: string): boolean {
  const originUrl = parseHttpUrl(origin)
  if (originUrl === undefined) return false
  if (originUrl.username !== '' || originUrl.password !== '') return false
  const host = get('host')
  if (host === undefined) return true
  const hostUrl = parseAuthority(host)
  if (hostUrl === undefined) return false
  return originUrl.protocol === hostUrl.protocol && originUrl.host === hostUrl.host
}

function evaluateTrust(get: (name: string) => string | undefined, options: TrustOptions): boolean {
  if (!hasTrustedHost(get, options.requireLoopbackHost !== false)) return false
  if (get('sec-fetch-site') === 'cross-site') return false
  const origin = get('origin')
  if (origin === undefined) return true
  if (origin === 'null') return false
  return isSameOrigin(get, origin)
}

/**
 * 判断 Node 请求能否进入本插件 API（`webServer` 通道）。
 *
 * @param request - Node 请求（只读 headers）。
 * @returns Host 为回环且浏览器标记一致时为 true。
 */
export function isTrustedApiRequest(request: TrustRequest): boolean {
  return evaluateTrust(name => header(request.headers, name), { requireLoopbackHost: true })
}

/**
 * 判断 WHATWG 请求能否进入本插件 API（`connection.fetch` 通道）。
 *
 * @param request - 标准 Request；重定向后的 Origin 由宿主负责。
 * @param options - `requireLoopbackHost: false` 时不要求 Host 头。
 */
export function isTrustedWebRequest(request: Request, options: TrustOptions = {}): boolean {
  return evaluateTrust(name => request.headers.get(name) ?? undefined, options)
}
