/**
 * Provider settings for the REA MCP child process.
 *
 * REA enables JADX, Apktool, adb, WABT and the other engines from environment
 * variables, and it re-checks availability per call: once a binary exists at
 * the configured path it becomes usable without restarting the MCP server.
 * The MCP child is spawned with a fixed environment, though, so the values
 * have to be present when it starts.
 *
 * Sources, highest precedence first:
 * 1. the Host process environment (`REA_*`, `GHIDRA_INSTALL_DIR`, `JAVA_HOME`);
 * 2. `<dataDir>/providers.json`, a flat map of the same variable names.
 *    It exists so a provider can be wired without touching the OS environment
 *    or restarting the DSH session: the workbench's "重启连接" button re-mounts
 *    the MCP child, which re-reads this file.
 * 3. the bundle row config (`ghidraHome`, `javaHome`), unchanged defaults.
 *
 * Everything is best effort: a malformed file or a relative path is ignored
 * and reported, never thrown, because it must not stop the workbench.
 */

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import type { CatalogProviderView } from '../shared/contract.js'
import { PROVIDER_ENV, PROVIDER_IDS, type ProviderId, type ProviderSource } from '../shared/providers.js'

/** Filesystem shape behind one provider variable. */
export type ProviderKind = 'file' | 'directory' | 'config'

/** One known provider variable. */
export interface ProviderDefinition {
  id: ProviderId
  envVariable: string
  kind: ProviderKind
}

/** Providers in display order, with the shape their value points at. */
const PROVIDER_KINDS: Readonly<Record<ProviderId, ProviderKind>> = {
  ghidra: 'directory',
  ida: 'config',
  jadx: 'file',
  apktool: 'file',
  adb: 'file',
  wabt: 'directory',
  kuna: 'file',
}

/** Providers in display order, with the shape their value points at. */
export const PROVIDERS: readonly ProviderDefinition[] = PROVIDER_IDS.map(id => ({
  id,
  envVariable: PROVIDER_ENV[id],
  kind: PROVIDER_KINDS[id],
}))

/** Provider variables, used to keep the generic pass-through from bypassing validation. */
const KNOWN_PROVIDER_VARIABLES: ReadonlySet<string> = new Set(
  PROVIDERS.map(definition => definition.envVariable),
)

/**
 * Variables the file may set that are not providers themselves. The JVM is
 * REA's own prerequisite and shares the same "absolute path" rule.
 */
const SUPPORT_VARIABLES: readonly string[] = ['JAVA_HOME']

/** One resolved provider variable. */
export interface ProviderSetting {
  id: ProviderId
  envVariable: string
  value: string
  source: ProviderSource
}

/** One rejected file entry, kept for the status panel. */
export interface ProviderRejection {
  key: string
  reason: string
}

/** Result of resolving every provider variable. */
export interface ProviderResolution {
  settings: ProviderSetting[]
  env: Record<string, string>
  rejected: ProviderRejection[]
}

/** Options the resolver accepts. */
export interface ResolveProviderOptions {
  env: NodeJS.ProcessEnv
  dataDir: string
  /** Row config defaults, applied last. */
  defaults?: Record<string, string>
  /** File reader (injected for tests). */
  readText?: (path: string) => string | undefined
  /** Existence probe (injected for tests). */
  exists?: (path: string) => boolean
}

/** File name inside the plugin data directory. */
export const PROVIDERS_FILE_NAME = 'providers.json'

/**
 * Absolute path of the provider settings file.
 *
 * @param dataDir - plugin data directory.
 */
export function providersFilePath(dataDir: string): string {
  return join(dataDir, PROVIDERS_FILE_NAME)
}

/**
 * Resolve the effective provider environment.
 *
 * @param options - host environment, data directory, defaults and seams.
 * @returns settings in display order, the child environment, and rejected keys.
 */
export function resolveProviders(options: ResolveProviderOptions): ProviderResolution {
  const file = readProviderFile(options)
  const settings: ProviderSetting[] = []
  const env: Record<string, string> = {}

  for (const definition of PROVIDERS) {
    const candidate = pickValue(definition, options.env[definition.envVariable], 'environment')
      ?? pickValue(definition, file.values[definition.envVariable], 'file')
      ?? pickValue(definition, options.defaults?.[definition.envVariable], 'config')
    if (candidate === undefined) continue
    settings.push(candidate)
    env[candidate.envVariable] = candidate.value
  }

  const java = firstNonEmpty(options.env.JAVA_HOME)
    ?? file.values.JAVA_HOME
    ?? firstNonEmpty(options.defaults?.JAVA_HOME)
  if (java !== undefined) env.JAVA_HOME = java

  // `REA_*` variables beyond the known providers (heap, deadlines, catalog
  // profile) stay with the REA release and must reach the child untouched.
  // A known variable keeps the value the resolver accepted above, so a
  // relative path cannot slip in through this generic path.
  for (const [key, value] of Object.entries(options.env)) {
    if (value === undefined || value === '' || key === '' || !isReaVariable(key)) continue
    if (env[key] !== undefined) continue
    if (KNOWN_PROVIDER_VARIABLES.has(key) || SUPPORT_VARIABLES.includes(key)) continue
    env[key] = value
  }

  return { settings, env, rejected: file.rejected }
}

/**
 * Provider environment for any REA child this plugin starts (MCP or CLI).
 *
 * Central entry point so the workbench, the CLI and the docs use one
 * precedence rule and one file name.
 *
 * @param config - row config with the data directory and engine defaults.
 * @param env - host environment (injected in tests).
 * @returns the variables to merge into the child environment.
 */
export function providerEnvironment(
  config: { dataDir: string; ghidraHome: string; javaHome: string },
  env: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  return resolveProviders({
    env,
    dataDir: config.dataDir,
    defaults: { GHIDRA_INSTALL_DIR: config.ghidraHome, JAVA_HOME: config.javaHome },
  }).env
}

/**
 * Provider rows for the capability panel.
 *
 * @param options - same inputs as {@link resolveProviders}.
 * @returns one row per provider, in display order.
 */
export function providerStatuses(options: ResolveProviderOptions): CatalogProviderView[] {
  const resolution = resolveProviders(options)
  const exists = options.exists ?? existsSync
  return PROVIDERS.map(definition => {
    const setting = resolution.settings.find(item => item.id === definition.id)
    if (setting === undefined) return { id: definition.id, envVariable: definition.envVariable, installed: false }
    return {
      id: definition.id,
      envVariable: definition.envVariable,
      value: setting.value,
      source: setting.source,
      installed: exists(setting.value),
    }
  })
}

interface ProviderFile {
  values: Record<string, string>
  rejected: ProviderRejection[]
}

function readProviderFile(options: ResolveProviderOptions): ProviderFile {
  const readText = options.readText ?? defaultReadText
  const text = readText(providersFilePath(options.dataDir))
  if (text === undefined) return { values: {}, rejected: [] }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { values: {}, rejected: [{ key: PROVIDERS_FILE_NAME, reason: 'must be valid JSON' }] }
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { values: {}, rejected: [{ key: PROVIDERS_FILE_NAME, reason: 'must be a JSON object' }] }
  }
  const known = new Set([...KNOWN_PROVIDER_VARIABLES, ...SUPPORT_VARIABLES])
  const values: Record<string, string> = {}
  const rejected: ProviderRejection[] = []
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (!known.has(key)) {
      rejected.push({ key, reason: 'is not a provider variable this build reads' })
      continue
    }
    if (typeof value !== 'string' || value.trim() === '') {
      rejected.push({ key, reason: 'must be a non-empty string' })
      continue
    }
    if (!isAbsolutePath(value)) {
      rejected.push({ key, reason: 'must be an absolute path' })
      continue
    }
    values[key] = value
  }
  return { values, rejected }
}

function defaultReadText(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return undefined
  }
}

function pickValue(
  definition: ProviderDefinition,
  value: string | undefined,
  source: ProviderSource,
): ProviderSetting | undefined {
  if (value === undefined || value.trim() === '') return undefined
  if (source !== 'config' && !isAbsolutePath(value)) return undefined
  return { id: definition.id, envVariable: definition.envVariable, value, source }
}

/** One of the variables this module forwards: providers, Ghidra/JDK, REA knobs. */
function isReaVariable(key: string): boolean {
  return key === 'GHIDRA_INSTALL_DIR' || key === 'JAVA_HOME' || /^REA_[A-Z0-9_]+$/.test(key)
}

/** First defined, non-blank value. */
function firstNonEmpty(value: string | undefined): string | undefined {
  return value === undefined || value.trim() === '' ? undefined : value
}

/**
 * Whether a path is absolute on either platform.
 *
 * @param value - candidate path.
 */
export function isAbsolutePath(value: string): boolean {
  return /^[A-Za-z]:[\\/]/u.test(value) || value.startsWith('/')
}
