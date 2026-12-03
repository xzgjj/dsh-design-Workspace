/**
 * Browser-trust fence for `/rea/api/*`.
 *
 * Mirrors the Host fence DSH applies to its own `/api`: it defends DNS
 * rebinding (Host names the attacker's domain) and cross-site requests fired
 * from a malicious page. The DSH webserver itself has no authentication, so
 * this fence is the only thing that keeps a random web page from driving local
 * analysis and reading its results.
 *
 * Policy: loopback Host only (localhost, 127/8, [::1]); `sec-fetch-site:
 * cross-site` refused; an attached Origin must equal the Host authority;
 * `Origin: null` (sandboxed iframe, file:) refused.
 */

import type { IncomingHttpHeaders } from 'node:http'

/** Request facts the fence reads. */
export interface TrustRequest {
  headers: IncomingHttpHeaders
}

/** Whether a WHATWG hostname is the local loopback authority. */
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
 * Decide whether one request may reach the plugin API.
 *
 * @param request - Node request facts (headers only).
 * @returns true when the Host is loopback and any browser markers agree.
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
