/**
 * Provider identities shared by the catalog, the Host, and the MCP mount.
 *
 * A "provider" is a separate analysis engine or toolchain REA launches on
 * demand (JADX, Apktool, adb, WABT, Ghidra, IDA, Kuna). Each one is selected by
 * an environment variable; the workbench never probes the binaries itself, it
 * only reports what is configured.
 */

/** Deep-analysis engines and external toolchains REA can launch. */
export type ProviderId = 'ghidra' | 'ida' | 'jadx' | 'apktool' | 'adb' | 'wabt' | 'kuna'

/** Every provider, in display order. */
export const PROVIDER_IDS: readonly ProviderId[] = [
  'ghidra',
  'ida',
  'jadx',
  'apktool',
  'adb',
  'wabt',
  'kuna',
]

/** Where an effective provider value came from. */
export type ProviderSource = 'environment' | 'file' | 'config'

/** Environment variable that selects each provider. */
export const PROVIDER_ENV: Readonly<Record<ProviderId, string>> = {
  ghidra: 'GHIDRA_INSTALL_DIR',
  ida: 'REA_IDA_MCP_CONFIG',
  jadx: 'REA_JADX_MCP_JAR',
  apktool: 'REA_APKTOOL_COMMAND',
  adb: 'REA_ADB_PATH',
  wabt: 'REA_WABT_BIN_DIRECTORY',
  kuna: 'REA_KUNA_COMMAND',
}

/**
 * Whether a value names a provider.
 *
 * @param value - candidate id.
 * @returns true for one of {@link PROVIDER_IDS}.
 */
export function isProviderId(value: unknown): value is ProviderId {
  return typeof value === 'string' && (PROVIDER_IDS as readonly string[]).includes(value)
}
