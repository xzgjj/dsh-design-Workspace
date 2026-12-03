/**
 * Mounts the DSH MCP client for the REA server from inside this bundle.
 *
 * Desktop profiles keep every `@deepseek-ai/dsh-mcp-client` Loader row
 * disabled, so the bundle does not rely on a row: it resolves the client from
 * the active profile's `node_modules` (Node package resolution), then from the
 * installation Node was launched with, verifies the package name, and mounts
 * it with `ctx.plugin`. Mounts are generation-guarded so a restart can never
 * leave two clients (or an unreachable previous handle) behind.
 */

import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

import type { ReaConfig } from './config.js'
import { REA_MCP_SUBCOMMAND } from './rea-adapter.js'

/** Connection lifecycle this module can observe. */
export interface MountState {
  status: 'idle' | 'mounting' | 'mounted' | 'failed'
  error?: string
  /** Disposer of the mounted client plugin, when the host returned one. */
  dispose?: () => void
  /** Bumped by every mount/unmount so a late import cannot overwrite state. */
  generation: number
}

/** Minimal host-context slice used for mounting. */
export interface MountContext {
  plugin?(plugin: unknown, config?: unknown): unknown
  get(name: 'mcpManager'): { list(): readonly unknown[] } | undefined
  get(name: 'tools'): { schemas(): ReadonlyArray<{ name: string }> } | undefined
}

/** External MCP server view, as far as this module reads it. */
interface ServerView {
  name?: unknown
}

/** Resolver seam so tests do not depend on the machine's installation. */
export type ClientResolver = () => string | undefined

const CLIENT_PACKAGE = '@deepseek-ai/dsh-mcp-client'

function profileDirCandidates(env: NodeJS.ProcessEnv): string[] {
  const candidates: string[] = []
  if (env.DSH_PROFILE_DIR !== undefined && env.DSH_PROFILE_DIR !== '') {
    candidates.push(env.DSH_PROFILE_DIR)
  }
  if (env.DSH_HOME !== undefined && env.DSH_HOME !== '' && env.DSH_PROFILE !== undefined && env.DSH_PROFILE !== '') {
    candidates.push(join(env.DSH_HOME, 'profiles', env.DSH_PROFILE))
  }
  return candidates
}

function readManifest(dir: string): { name?: unknown; main?: unknown; exports?: unknown } | undefined {
  try {
    return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
      name?: unknown
      main?: unknown
      exports?: unknown
    }
  } catch {
    return undefined
  }
}

/**
 * Nearest package root above an entry path that names the expected package.
 * Works for `lib/index.js`, `dist/esm/index.js`, and root-level entries.
 */
function packageDirOf(entry: string, expected: string): string | undefined {
  let dir = dirname(entry)
  for (let depth = 0; depth < 6; depth += 1) {
    if (existsSync(join(dir, 'package.json'))) {
      const manifest = readManifest(dir)
      if (manifest?.name === expected) return dir
    }
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return undefined
}

/** Resolve the package entry from its manifest (exports string/object, or main). */
function entryOf(packageDir: string): string | undefined {
  const manifest = readManifest(packageDir)
  if (manifest === undefined) return undefined
  const exportsField = manifest.exports
  let relative: string | undefined
  if (typeof exportsField === 'string') relative = exportsField
  else if (typeof exportsField === 'object' && exportsField !== null) {
    const dot = (exportsField as Record<string, unknown>)['.']
    if (typeof dot === 'string') relative = dot
    else if (typeof dot === 'object' && dot !== null) {
      const fallback = dot as Record<string, unknown>
      if (typeof fallback.default === 'string') relative = fallback.default
      else if (typeof fallback.import === 'string') relative = fallback.import
    }
  }
  if (relative === undefined && typeof manifest.main === 'string') relative = manifest.main
  if (relative === undefined) relative = 'lib/index.js'
  const entry = join(packageDir, relative)
  return existsSync(entry) ? entry : undefined
}

function findByPackageDir(dir: string): string | undefined {
  const candidates = [
    join(dir, 'node_modules', '@deepseek-ai', 'dsh-mcp-client'),
    join(dir, 'node_modules', '@deepseek-ai', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-mcp-client'),
  ]
  for (const packageDir of candidates) {
    const manifest = readManifest(packageDir)
    if (manifest?.name !== CLIENT_PACKAGE) continue
    const entry = entryOf(packageDir)
    if (entry !== undefined) return entry
  }
  return undefined
}

/** The script Node was launched with; not user data like other argv entries. */
function scriptAnchor(argv: readonly string[]): string | undefined {
  const script = argv[1]
  if (script === undefined || !/[\\/]/.test(script)) return undefined
  let dir = dirname(script)
  for (let depth = 0; depth < 9; depth += 1) {
    const found = findByPackageDir(dir)
    if (found !== undefined) return found
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return undefined
}

/**
 * Resolve the client entry.
 *
 * Order: the active profile's own `node_modules`, then the installation that
 * launched this process. Every candidate is verified by package name.
 *
 * @param options - environment and argv (injectable for tests).
 * @returns the entry path, or undefined when nothing provides the client.
 */
export function resolveClientPath(
  options: { env?: NodeJS.ProcessEnv; argv?: readonly string[] } = {},
): string | undefined {
  const env = options.env ?? process.env
  for (const profileDir of profileDirCandidates(env)) {
    try {
      const requireFromProfile = createRequire(join(profileDir, 'package.json'))
      const entry = requireFromProfile.resolve(CLIENT_PACKAGE)
      if (packageDirOf(entry, CLIENT_PACKAGE) !== undefined) return entry
    } catch {
      // try the next candidate
    }
  }
  return scriptAnchor(options.argv ?? process.argv)
}

/**
 * Count tools the server registered in this Agent's tool registry.
 *
 * @param ctx - host context.
 * @param serverName - MCP server name.
 * @returns the number of `mcp__<serverName>__*` tools.
 */
export function countServerTools(ctx: MountContext, serverName: string): number {
  const prefix = `mcp__${serverName}__`
  try {
    const schemas = ctx.get('tools')?.schemas() ?? []
    return schemas.filter(tool => tool.name.startsWith(prefix)).length
  } catch {
    return 0
  }
}

/**
 * Whether an external Loader row already owns this server name.
 *
 * @param ctx - host context.
 * @param serverName - MCP server name.
 */
function hasExternalRow(ctx: MountContext, serverName: string): boolean {
  try {
    const views = ctx.get('mcpManager')?.list() ?? []
    return views.some(view => (view as ServerView).name === serverName)
  } catch {
    return false
  }
}

/**
 * Mount the MCP client for one server.
 *
 * @param ctx - host context.
 * @param config - resolved plugin config.
 * @param state - mutable state this call fills in.
 * @param resolve - client entry resolver (defaults to {@link resolveClientPath}).
 * @param providerEnv - provider variables for the child process; evaluated at
 *   mount time so a restart picks up a `providers.json` edit. Provider values
 *   win over the row config's Ghidra/JDK defaults.
 */
export function mountMcpClient(
  ctx: MountContext,
  config: ReaConfig,
  state: MountState,
  resolve: ClientResolver = () => resolveClientPath(),
  providerEnv?: () => Record<string, string>,
): void {
  if (state.status === 'mounting' || state.status === 'mounted') return
  if (hasExternalRow(ctx, config.mcpServerName)) {
    state.status = 'mounted'
    return
  }
  if (typeof ctx.plugin !== 'function') {
    state.status = 'failed'
    state.error = 'this Host does not expose ctx.plugin'
    return
  }
  const clientPath = resolve()
  if (clientPath === undefined) {
    state.status = 'failed'
    state.error = 'MCP client not found (profile or installation)'
    return
  }
  const generation = state.generation + 1
  state.generation = generation
  state.status = 'mounting'
  void import(pathToFileURL(clientPath).href)
    .then(module => {
      if (state.generation !== generation) return
      const handle = ctx.plugin?.(module, {
        serverName: config.mcpServerName,
        transport: 'stdio',
        command: config.nodeExecutable,
        args: [config.reaScript, REA_MCP_SUBCOMMAND],
        failOnStartupError: false,
        env: {
          GHIDRA_INSTALL_DIR: config.ghidraHome,
          JAVA_HOME: config.javaHome,
          REA_MCP_TOOL_CATALOG_PROFILE: 'hot-cold',
          ...(providerEnv?.() ?? {}),
        },
      })
      if (state.generation !== generation) {
        try {
          ;(handle as { dispose?: () => void })?.dispose?.()
        } catch {
          /* mounted then superseded; nothing else to do */
        }
        return
      }
      if (typeof (handle as { dispose?: unknown })?.dispose === 'function') {
        state.dispose = (handle as { dispose: () => void }).dispose
      }
      state.status = 'mounted'
    })
    .catch((error: unknown) => {
      if (state.generation !== generation) return
      state.status = 'failed'
      state.error = error instanceof Error ? error.message : String(error)
    })
}

/**
 * Dispose the mounted client, if any, and return to idle. Bumps the generation
 * so an import still in flight cannot publish a stale mount.
 *
 * @param state - mount state.
 */
export function unmountMcpClient(state: MountState): void {
  state.generation += 1
  try {
    state.dispose?.()
  } catch {
    // a failed dispose must not block a replacement
  }
  state.dispose = undefined
  state.status = 'idle'
  state.error = undefined
}
