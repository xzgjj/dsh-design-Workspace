/**
 * What the workbench says REA can open, and what it cannot.
 *
 * This table is the single source for the 「工具目录」 capability panel and for
 * the picker's file filter. Rows are grounded in the REA 7 skill references
 * (`skills/reverse-engineer-anything/references/`): a format is `core` when the
 * bundled parsers read it, `provider` when a separately installed engine is
 * required, and `unsupported` when REA explicitly declines it. Display strings
 * are localized by row id in `locale.ts`; this module stays language-neutral.
 */

import type { ProviderId } from './providers.js'

/** How far REA can go with one format family. */
export type FormatSupport = 'core' | 'provider' | 'unsupported'

/** One row of the capability table. */
export interface FormatRow {
  id: string
  /** Extensions or container names, shown verbatim. */
  formats: string[]
  support: FormatSupport
  /** Engine the row depends on; only for `provider` rows. */
  provider?: ProviderId
}

/** Format families, core lanes first so the panel reads top-down. */
export const FORMAT_ROWS: readonly FormatRow[] = [
  {
    id: 'native',
    formats: ['.exe', '.dll', '.sys', '.efi', '.so', '.elf', '.dylib', '.o'],
    support: 'core',
  },
  {
    id: 'managed',
    formats: ['.NET .exe', '.NET .dll', '.netmodule'],
    support: 'core',
  },
  {
    id: 'archives',
    formats: ['.zip', '.jar', '.apk', '.ipa', '.msix', '.appx', '.dmg', '.asar', 'PyInstaller', 'Bun', 'Deno'],
    support: 'core',
  },
  {
    id: 'javascript',
    formats: ['.js', '.asar', 'JS/Electron 目录', 'bundle'],
    support: 'core',
  },
  {
    id: 'firmware',
    formats: ['UEFI 卷', 'ESP32 镜像', '.rom', '.bin', '.hex'],
    support: 'core',
  },
  {
    id: 'android-code',
    formats: ['.apk', '.dex'],
    support: 'provider',
    provider: 'jadx',
  },
  {
    id: 'android-resources',
    formats: ['AndroidManifest.xml', 'resources.arsc'],
    support: 'provider',
    provider: 'apktool',
  },
  {
    id: 'android-device',
    formats: ['adb 设备', '模拟器'],
    support: 'provider',
    provider: 'adb',
  },
  {
    id: 'wasm',
    formats: ['.wasm'],
    support: 'provider',
    provider: 'wabt',
  },
  {
    id: 'source-repository',
    formats: ['源码仓库'],
    support: 'unsupported',
  },
  {
    id: 'runtime-state',
    formats: ['内存 dump', '进程注入', '反射/动态加载'],
    support: 'unsupported',
  },
  {
    id: 'encrypted-payload',
    formats: ['加密 ZIP/RAR', 'gzip/xz/zstd 整文件容器', 'flash-encrypted 固件'],
    support: 'unsupported',
  },
  {
    id: 'isa-variants',
    formats: ['big-endian ARM', '未支持的自定义 ISA'],
    support: 'unsupported',
  },
]

/** Lanes that always work without an external engine. */
export const CORE_FORMATS: readonly FormatRow[] = FORMAT_ROWS.filter(row => row.support === 'core')

/**
 * Whether a file extension is worth offering in the target picker.
 *
 * The picker filters by these extensions so it cannot advertise a file the
 * Host would reject; directories are always listed.
 *
 * @param extension - lower-case extension including the dot.
 * @returns true when a core lane or an APK/JAR archive can open it.
 */
export function isAnalyzableExtension(extension: string): boolean {
  return PICKER_EXTENSIONS.has(extension)
}

/** Extensions the picker offers: formats REA documents it can open. */
export const PICKER_EXTENSIONS: ReadonlySet<string> = new Set([
  '.exe',
  '.dll',
  '.sys',
  '.efi',
  '.so',
  '.dylib',
  '.elf',
  '.o',
  '.bin',
  '.apk',
  '.ipa',
  '.jar',
  '.zip',
  '.js',
  '.asar',
  '.hex',
  '.rom',
  '.dex',
  '.wasm',
])


