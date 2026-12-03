/**
 * Minimal web tools scoped to one REA agent.
 *
 * The installed Harness profile does not expose a web-search plugin, so the
 * workbench registers two agent-scoped tools itself: a 360 search adapter for
 * discovery and a bounded HTTP fetcher for reading a chosen source. Both return
 * JSON strings and never execute page scripts.
 *
 * Failure surfaces:
 * - `fetch`/timeout errors are returned as `{ error }` JSON, never thrown, so a
 *   failed lookup leaves the agent turn running.
 * - `rea_web_fetch` accepts only absolute HTTP(S) URLs and refuses loopback or
 *   private-network hosts to avoid turning the plugin into an SSRF primitive.
 */

import { lookup } from 'node:dns/promises'

const SEARCH_ENDPOINT = 'https://www.so.com/s?q='
const SEARCH_TIMEOUT_MS = 12_000
const FETCH_TIMEOUT_MS = 15_000
const MAX_FETCH_BYTES = 300_000
const MAX_FETCH_CHARS = 20_000
const MAX_REDIRECTS = 3
const MAX_RESULTS = 8
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'

/** Structural subset of the agent setup context used to add scoped tools. */
export interface WebToolContext {
  tools?: {
    register(definition: WebToolDefinition): (() => void) | void
  }
}

interface WebToolDefinition {
  name: string
  description: string
  parameters: Record<string, unknown>
  output: {
    schema: Record<string, unknown>
    render(args: unknown, value: unknown): Array<{ type: 'text'; text: string }>
  }
  execute(args: unknown, exec: { signal?: AbortSignal }): Promise<string>
}

/** One parsed search hit. */
export interface WebSearchHit {
  title: string
  url: string
  snippet: string
}

/**
 * Register `rea_web_search` and `rea_web_fetch` on the agent scope.
 *
 * Registration failures are contained: a Host that does not expose `tools`
 * simply runs without these two tools.
 */
export function registerWebTools(agentCtx: WebToolContext): void {
  if (agentCtx.tools === undefined || typeof agentCtx.tools.register !== 'function') return
  try {
    agentCtx.tools.register(searchTool())
    agentCtx.tools.register(fetchTool())
  } catch {
    // Optional capability: never fail agent creation because a tool cannot mount.
  }
}

function searchTool(): WebToolDefinition {
  return {
    name: 'rea_web_search',
    description:
      '联网搜索网页标题、链接和摘要。用于需要最新外部信息、版本、公告或来源的场景；' +
      '搜索结果只是候选，重要结论应再用 rea_web_fetch 打开原文核对，并在回答中附上 URL。',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '搜索关键词' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: String(value) }],
    },
    async execute(args, exec) {
      const query = stringArg(args, 'query')
      if (query === '') return JSON.stringify({ error: 'query is required' })
      try {
        const response = await fetch(`${SEARCH_ENDPOINT}${encodeURIComponent(query)}`, {
          headers: { 'user-agent': USER_AGENT, accept: 'text/html' },
          signal: fetchSignal(exec.signal, SEARCH_TIMEOUT_MS),
        })
        if (!response.ok) {
          return JSON.stringify({ error: `search returned HTTP ${response.status}` })
        }
        const html = await response.text()
        return JSON.stringify({ query, results: extractSearchResults(html) })
      } catch (caught) {
        return JSON.stringify({ error: messageOf(caught) })
      }
    },
  }
}

function fetchTool(): WebToolDefinition {
  return {
    name: 'rea_web_fetch',
    description:
      '读取一个 HTTP(S) 网页并返回纯文本（最多 20000 字符），不执行脚本、不下载文件。' +
      '只接受公网地址；拒绝 localhost、回环和私有网段。用于核对搜索结果的原文与来源。',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: '绝对 HTTP(S) URL' },
      },
      required: ['url'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: String(value) }],
    },
    async execute(args, exec) {
      const url = stringArg(args, 'url')
      const checked = await checkPublicDestination(url)
      if (checked !== null) return JSON.stringify({ error: checked })
      try {
        let current = url
        for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
          const response = await fetch(current, {
            headers: { 'user-agent': USER_AGENT, accept: 'text/html,text/plain,application/json;q=0.9' },
            redirect: 'manual',
            signal: fetchSignal(exec.signal, FETCH_TIMEOUT_MS),
          })
          const location = response.headers.get('location')
          if (response.status >= 300 && response.status < 400 && location !== null) {
            if (hop === MAX_REDIRECTS) {
              return JSON.stringify({ error: 'too many redirects' })
            }
            const next = new URL(location, current).href
            const redirectCheck = await checkPublicDestination(next)
            if (redirectCheck !== null) {
              return JSON.stringify({ error: `redirect blocked: ${redirectCheck}` })
            }
            current = next
            continue
          }
          const contentType = response.headers.get('content-type') ?? ''
          if (!isTextual(contentType)) {
            return JSON.stringify({
              url: current,
              status: response.status,
              contentType,
              error: 'unsupported content type',
            })
          }
          const raw = await readBoundedText(response, MAX_FETCH_BYTES)
          const text = stripHtml(raw).slice(0, MAX_FETCH_CHARS)
          return JSON.stringify({
            url: current,
            status: response.status,
            contentType,
            truncated: text.length >= MAX_FETCH_CHARS,
            text,
          })
        }
        return JSON.stringify({ error: 'too many redirects' })
      } catch (caught) {
        return JSON.stringify({ error: messageOf(caught) })
      }
    },
  }
}

/** True when a content type can be decoded and read as text. */
export function isTextual(contentType: string): boolean {
  const type = contentType.split(';', 1)[0]?.trim().toLowerCase() ?? ''
  if (type === '') return true
  return (
    type.startsWith('text/') ||
    type.includes('json') ||
    type.includes('xml') ||
    type.includes('javascript') ||
    type.includes('xhtml')
  )
}

/** Read at most `limit` bytes so a hostile page cannot exhaust Host memory. */
export async function readBoundedText(response: Response, limit: number): Promise<string> {
  if (response.body === null) return ''
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let bytes = 0
  let text = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      text += decoder.decode(value, { stream: true })
      if (bytes >= limit) {
        await reader.cancel()
        break
      }
    }
    text += decoder.decode()
    return text
  } finally {
    reader.releaseLock()
  }
}

/** Parse the public result list of a 360 search page. */
export function extractSearchResults(html: string): WebSearchHit[] {
  const hits: WebSearchHit[] = []
  const blocks = html.split(/<li[^>]*class="[^"]*res-list[^"]*"[^>]*>/i).slice(1)
  for (const block of blocks) {
    const title = textOfFirst(block, /<h3[^>]*>([\s\S]*?)<\/h3>/i)
    const url = attributeOfFirst(block, /<h3[^>]*>[\s\S]*?<a[^>]*data-mdurl="([^"]+)"/i)
    const snippet = textOfFirst(block, /<p[^>]*class="[^"]*res-desc[^"]*"[^>]*>([\s\S]*?)<\/p>/i)
    if (title === '' || url === '') continue
    hits.push({ title, url: decodeEntities(url), snippet })
    if (hits.length >= MAX_RESULTS) break
  }
  return hits
}

/** Reduce an HTML document to readable text without executing anything. */
export function stripHtml(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      // Inline marks carry no word boundary; removing them without a space keeps CJK titles intact.
      .replace(/<\/?(?:em|b|strong|i|span|a|cite|sup|sub|u|s|mark|code|small|font)\b[^>]*>/gi, '')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t\r\f\v]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim()
}

/**
 * Return an error message for a non-public URL, or null when it may be fetched.
 *
 * IP literals and obvious private hostnames are refused. IPv4-mapped IPv6
 * (`::ffff:127.0.0.1`), IPv6 loopback/unique-local/link-local, CGNAT and
 * documentation ranges are covered as well; DNS names are resolved separately
 * by {@link checkPublicDestination} before the request leaves the Host.
 */
export function checkPublicUrl(raw: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    return 'url must be an absolute HTTP(S) URL'
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return 'only http and https URLs are allowed'
  }
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '')
  if (isPrivateHostname(host)) {
    return 'loopback and private-network URLs are not allowed'
  }
  return null
}

/**
 * Check a URL before every fetch hop: literal ranges synchronously, DNS names
 * by resolving every address. This closes the `localhost`-alias and
 * private-DNS-record bypass that a string check alone cannot see.
 *
 * @param raw - absolute HTTP(S) URL.
 * @returns an error message, or null when the destination is public.
 */
export async function checkPublicDestination(raw: string): Promise<string | null> {
  const literal = checkPublicUrl(raw)
  if (literal !== null) return literal
  const parsed = new URL(raw)
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '')
  if (isIpLiteral(host)) return null
  try {
    const addresses = await lookup(host, { all: true, verbatim: true })
    if (addresses.length === 0) return 'host did not resolve to an address'
    for (const entry of addresses) {
      if (isPrivateAddress(entry.address)) {
        return 'loopback and private-network URLs are not allowed'
      }
    }
    return null
  } catch {
    return 'host could not be resolved'
  }
}

function isPrivateHostname(host: string): boolean {
  const bare = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host
  if (
    bare === 'localhost' ||
    bare.endsWith('.localhost') ||
    bare === 'metadata.google.internal' ||
    bare === 'metadata' ||
    bare === 'instance-data'
  ) {
    return true
  }
  if (isIpLiteral(host)) return isPrivateAddress(bare)
  return false
}

function isIpLiteral(host: string): boolean {
  const bare = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(bare) || bare.includes(':')
}

/** True for IPv4/IPv6 literals that must never be fetched by a web tool. */
export function isPrivateAddress(address: string): boolean {
  const bare = address.startsWith('[') && address.endsWith(']') ? address.slice(1, -1) : address
  if (bare.includes(':')) return isPrivateIpv6(bare)
  return isPrivateIpv4(bare)
}

function isPrivateIpv4(address: string): boolean {
  const parts = address.split('.').map(part => Number(part))
  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) {
    return true
  }
  const [a = 0, b = 0, c = 0] = parts
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  )
}

function isPrivateIpv6(address: string): boolean {
  const groups = ipv6Groups(address.replace(/%.*$/, ''))
  if (groups === null) return true
  const [g0 = 0, g1 = 0, , , , g5 = 0, g6 = 0, g7 = 0] = groups
  if (groups.every(group => group === 0)) return true
  if (groups.slice(0, 7).every(group => group === 0) && g7 === 1) return true
  // IPv4-mapped (`::ffff:7f00:1`) and IPv4-compatible (`::7f00:1`).
  if (groups.slice(0, 5).every(group => group === 0) && (g5 === 0xffff || g5 === 0)) {
    const mapped = `${String(g6 >> 8)}.${String(g6 & 0xff)}.${String(g7 >> 8)}.${String(g7 & 0xff)}`
    return isPrivateIpv4(mapped)
  }
  // NAT64, unique-local, link-local, multicast, docs and IPv4 tunnels.
  if (g0 === 0x64 && g1 === 0xff9b) return true
  if ((g0 & 0xfe00) === 0xfc00) return true
  if ((g0 & 0xffc0) === 0xfe80) return true
  if ((g0 & 0xff00) === 0xff00) return true
  if (g0 === 0x2001 && g1 === 0x0db8) return true
  // Teredo (2001:0000::/32) and 6to4 (2002::/16) tunnel to arbitrary IPv4.
  if (g0 === 0x2001 && g1 === 0x0000) return true
  if (g0 === 0x2002) return true
  return false
}

/** Expand an IPv6 literal to eight 16-bit groups, or null when malformed. */
function ipv6Groups(address: string): number[] | null {
  const halves = address.split('::')
  if (halves.length > 2) return null
  const parse = (part: string): number[] | null => {
    if (part === '') return []
    const groups: number[] = []
    const tokens = part.split(':')
    for (const token of tokens) {
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(token)) {
        const octets = token.split('.').map(value => Number(value))
        if (octets.some(octet => octet < 0 || octet > 255)) return null
        groups.push(((octets[0] ?? 0) << 8) | (octets[1] ?? 0), ((octets[2] ?? 0) << 8) | (octets[3] ?? 0))
        continue
      }
      if (!/^[0-9a-f]{1,4}$/i.test(token)) return null
      groups.push(Number.parseInt(token, 16))
    }
    return groups
  }
  const left = parse(halves[0] ?? '')
  const right = halves.length === 2 ? parse(halves[1] ?? '') : []
  if (left === null || right === null) return null
  const missing = 8 - left.length - right.length
  if (halves.length === 1) return left.length === 8 ? left : null
  if (missing < 1) return null
  return [...left, ...Array<number>(missing).fill(0), ...right]
}

function textOfFirst(source: string, pattern: RegExp): string {
  const match = pattern.exec(source)
  if (match === null) return ''
  return stripHtml(match[1] ?? '').replace(/\s+/g, ' ').trim()
}

function attributeOfFirst(source: string, pattern: RegExp): string {
  return pattern.exec(source)?.[1] ?? ''
}

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
}

function stringArg(args: unknown, key: string): string {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) return ''
  const value = (args as Record<string, unknown>)[key]
  return typeof value === 'string' ? value.trim().slice(0, 4096) : ''
}

function fetchSignal(caller: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs)
  return caller === undefined ? timeout : AbortSignal.any([caller, timeout])
}

function messageOf(caught: unknown): string {
  return caught instanceof Error ? caught.message : String(caught)
}
