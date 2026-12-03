/**
 * Node runtime compatibility with REA's declared engine range:
 * `^22.23.4 || ^24.22.1 || >=26.12.1`.
 *
 * REA exits at startup on an unsupported runtime, so the workbench reports it
 * before anything is spawned.
 */

type Version = readonly [number, number, number]

/**
 * Parse a Node-style version string.
 *
 * @param value - text such as `v22.23.5` or `22.23.5`.
 * @returns the numeric triple, or `undefined` when unparsable.
 */
export function parseNodeVersion(value: string): Version | undefined {
  const match = /^v?(\d+)\.(\d+)\.(\d+)/.exec(value.trim())
  if (match === null) return undefined
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

function compare(a: Version, b: Version): number {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return (a[i] as number) - (b[i] as number)
  }
  return 0
}

/**
 * Whether a Node version satisfies REA's engine range.
 *
 * @param value - a version string such as `v22.23.5`.
 * @returns true when the runtime is supported.
 */
export function isNodeSupported(value: string): boolean {
  const version = parseNodeVersion(value)
  if (version === undefined) return false
  const [major, minor, patch] = version
  if (major === 22) return compare(version, [22, 23, 4]) >= 0
  if (major === 24) return compare(version, [24, 22, 1]) >= 0
  if (major >= 27) return true
  if (major === 26) return compare(version, [26, 12, 1]) >= 0
  return false
}
