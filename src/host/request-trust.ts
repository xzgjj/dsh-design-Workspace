/**
 * `/des-design/api/*` 的浏览器信任栅栏。
 *
 * 与 DSH 自己对 `/api` 的策略一致：只接受 loopback Host，拒绝 `cross-site`
 * 取源请求；带 Origin 时必须与 Host 同源；拒绝 `Origin: null`（沙箱 iframe /
 * file:）。DSH 的 web server 自身没有鉴权，这层栅栏是"任意网页不能驱动本地
 * 能力"的最低保障。
 */

import type { IncomingHttpHeaders } from 'node:http'

export interface TrustRequest {
  headers: IncomingHttpHeaders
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

function parseAuthority(authority: string): URL | undefined {
  try {
    return new URL(`http://${authority}`)
  } catch {
    return undefined
  }
}

/**
 * 判断一个请求能否进入本插件 API。
 *
 * @param request - Node 请求（只读 headers）。
 * @returns Host 为回环且浏览器标记一致时为 true。
 */
export function isTrustedApiRequest(request: TrustRequest): boolean {
  const host = header(request.headers, 'host')
  if (host === undefined) return false
  const hostUrl = parseAuthority(host)
  if (hostUrl === undefined) return false
  if (!isLoopbackHostname(hostUrl.hostname)) return false
  if (header(request.headers, 'sec-fetch-site') === 'cross-site') return false
  const origin = header(request.headers, 'origin')
  if (origin === undefined) return true
  if (origin === 'null') return false
  try {
    const originUrl = new URL(origin)
    if (originUrl.username !== '' || originUrl.password !== '') return false
    return originUrl.protocol === hostUrl.protocol && originUrl.host === hostUrl.host
  } catch {
    return false
  }
}
