/**
 * Read-only readiness probe for the isolated runtime.
 *
 * Nothing here spawns an analysis engine: it checks files and asks the Node
 * executable for its version. The probe is injectable so tests never touch the
 * real filesystem or spawn processes.
 */

import { execFile } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import type { RuntimeInfo } from '../shared/contract.js'
import type { ReaConfig } from './config.js'
import { isNodeSupported } from './node-version.js'
import { isSupportedReaVersion, readReaVersion } from './rea-adapter.js'

/** Filesystem and process primitives the probe needs. */
export interface RuntimeDeps {
  exists(path: string): Promise<boolean>
  readText(path: string): Promise<string | undefined>
  run(
    executable: string,
    args: string[],
    env: Record<string, string>,
  ): Promise<{ code: number; stdout: string; stderr: string }>
}

const GHIDRA_VERSION = /^application\.version=(.+)$/m
const JAVA_VERSION = /^JAVA_VERSION="?([^"\r\n]+)"?$/m

async function fileExists(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile()
  } catch {
    return false
  }
}

async function readTextIfAny(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return undefined
  }
}

function runFile(
  executable: string,
  args: string[],
  env: Record<string, string>,
): Promise<{ code: number; stdout: string; stderr: string }> {
  const base: Record<string, string> = {}
  for (const key of ['PATH', 'PATHEXT', 'SystemRoot', 'SYSTEMROOT', 'TEMP', 'TMP']) {
    const value = process.env[key]
    if (value !== undefined) base[key] = value
  }
  return new Promise(resolve => {
    execFile(
      executable,
      args,
      { env: { ...base, ...env }, windowsHide: true, timeout: 15_000, maxBuffer: 1 << 20 },
      (error, stdout, stderr) => {
        const code = error === null ? 0 : typeof error.code === 'number' ? error.code : 1
        resolve({ code, stdout: String(stdout), stderr: String(stderr) })
      },
    )
  })
}

/** Production deps over the real filesystem and `execFile`. */
export function nodeRuntimeDeps(): RuntimeDeps {
  return { exists: fileExists, readText: readTextIfAny, run: runFile }
}

/**
 * Probe Node, REA, Ghidra and the JDK without starting an engine.
 *
 * @param config - resolved row config.
 * @param deps - filesystem/process primitives (injectable for tests).
 * @returns the runtime snapshot used by `/rea/api/status`.
 */
export async function probeRuntime(
  config: ReaConfig,
  deps: RuntimeDeps = nodeRuntimeDeps(),
): Promise<RuntimeInfo> {
  const nodeExists = await deps.exists(config.nodeExecutable)
  let nodeVersion: string | undefined
  if (nodeExists) {
    const result = await deps.run(config.nodeExecutable, ['-v'], {})
    if (result.code === 0) nodeVersion = result.stdout.trim()
  }

  const reaInstalled = await deps.exists(config.reaScript)
  const reaVersion = reaInstalled ? await readReaVersion(config.reaScript, deps.readText) : undefined

  const properties = await deps.readText(join(config.ghidraHome, 'Ghidra', 'application.properties'))
  const ghidraPresent = properties !== undefined
  const ghidraVersion = properties?.match(GHIDRA_VERSION)?.[1]?.trim()

  const javaPresent = await deps.exists(join(config.javaHome, 'bin', 'java.exe'))
  const javaRelease = javaPresent ? await deps.readText(join(config.javaHome, 'release')) : undefined
  const javaVersion = javaRelease?.match(JAVA_VERSION)?.[1]?.trim()

  return {
    nodePath: config.nodeExecutable,
    ...(nodeVersion === undefined ? {} : { nodeVersion }),
    nodeCompatible: nodeVersion !== undefined && isNodeSupported(nodeVersion),
    reaScript: config.reaScript,
    reaInstalled,
    ...(reaVersion === undefined ? {} : { reaVersion }),
    reaSupported: isSupportedReaVersion(reaVersion),
    ghidraPath: config.ghidraHome,
    ghidraPresent,
    ...(ghidraVersion === undefined ? {} : { ghidraVersion }),
    javaPath: config.javaHome,
    javaPresent,
    ...(javaVersion === undefined ? {} : { javaVersion }),
  }
}
