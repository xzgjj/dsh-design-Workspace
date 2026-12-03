/**
 * Normalize REA CLI JSON into the text the workbench shows.
 *
 * REA returns an Evidence document whose shape differs per command: overview
 * results carry `normalized_result` facts, decompilation carries pseudocode
 * text. The extractor tolerates both and never throws; unparsable output is
 * returned verbatim.
 */

/** Result of parsing one CLI stdout payload. */
export interface ParsedOutput {
  text: string
  provider?: string
}

const TEXT_KEYS = ['pseudocode', 'text', 'decompiled', 'code', 'summary', 'overview'] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Parse REA stdout.
 *
 * @param raw - captured stdout.
 * @returns the display text and, when present, the provider name.
 */
export function parseReaOutput(raw: string): ParsedOutput {
  const trimmed = raw.trim()
  if (trimmed === '') return { text: '' }
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return { text: raw }
  }
  const text = extractText(parsed, 0)
  const provider = readProvider(parsed)
  return provider === undefined ? { text } : { text, provider }
}

function readProvider(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined
  const direct = value.provider
  if (isRecord(direct)) {
    const name = direct.name ?? direct.id
    if (typeof name === 'string' && name !== '') return name
  }
  const profile = value.analysis_profile
  if (isRecord(profile) && isRecord(profile.provider)) {
    const name = profile.provider.name ?? profile.provider.id
    if (typeof name === 'string' && name !== '') return name
  }
  return undefined
}

function extractText(value: unknown, depth: number): string {
  if (typeof value === 'string') return value
  if (!isRecord(value) || depth > 6) return printable(value)
  const normalized = value.normalized_result
  if (typeof normalized === 'string') return normalized
  const fromNormalized = pickText(normalized, depth + 1)
  if (fromNormalized !== undefined) return fromNormalized
  const raw = value.raw_result
  if (typeof raw === 'string') return raw
  const fromRaw = pickText(raw, depth + 1)
  if (fromRaw !== undefined) return fromRaw
  for (const key of TEXT_KEYS) {
    const candidate = value[key]
    if (typeof candidate === 'string' && candidate !== '') return candidate
  }
  return printable(value)
}

function pickText(value: unknown, depth: number): string | undefined {
  if (typeof value === 'string') return value
  if (!isRecord(value) || depth > 6) return undefined
  for (const key of TEXT_KEYS) {
    const candidate = value[key]
    if (typeof candidate === 'string' && candidate !== '') return candidate
  }
  return undefined
}

function printable(value: unknown): string {
  if (value === undefined) return ''
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

/** One provider rejection inside a REA error payload. */
export interface ParsedReaRejection {
  providerId?: string
  code?: string
  reason?: string
}

/** Structured REA failure recovered from a non-zero CLI exit. */
export interface ParsedReaError {
  message: string
  code?: string
  remediation?: string
  requestedProviderId?: string
  rejections?: ParsedReaRejection[]
}

function readRemediation(value: unknown): string | undefined {
  if (typeof value === 'string' && value !== '') return value
  if (isRecord(value) && typeof value.action === 'string' && value.action !== '') return value.action
  return undefined
}

function readRejections(details: unknown): ParsedReaRejection[] | undefined {
  if (!isRecord(details) || !Array.isArray(details.rejections)) return undefined
  const rows = details.rejections.flatMap(item => {
    if (!isRecord(item)) return []
    const row: ParsedReaRejection = {}
    if (typeof item.provider_id === 'string') row.providerId = item.provider_id
    if (typeof item.code === 'string') row.code = item.code
    if (typeof item.reason === 'string') row.reason = item.reason
    return [row]
  })
  return rows.length === 0 ? undefined : rows
}

/**
 * Recover the structured error REA prints on stdout when a command fails.
 *
 * REA exits non-zero and writes a JSON object to stdout; stderr is usually
 * empty. Without this, the workbench can only report "exited with code 1" and
 * hides the real cause (for example a provider readiness failure).
 *
 * @param raw - captured stdout.
 * @returns the parsed failure, or undefined when stdout is not a REA error.
 */
export function parseReaError(raw: string): ParsedReaError | undefined {
  const trimmed = raw.trim()
  if (!trimmed.startsWith('{')) return undefined
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return undefined
  }
  if (!isRecord(parsed)) return undefined
  const envelope = parsed.ok === false && isRecord(parsed.error) ? parsed.error : parsed
  if (!isRecord(envelope)) return undefined
  const message =
    typeof envelope.message === 'string' && envelope.message !== ''
      ? envelope.message
      : typeof parsed.error === 'string' && parsed.error !== ''
        ? parsed.error
        : typeof envelope.error === 'string' && envelope.error !== ''
          ? envelope.error
          : undefined
  if (message === undefined) return undefined
  const failure: ParsedReaError = { message }
  if (typeof envelope.code === 'string' && envelope.code !== '') failure.code = envelope.code
  const remediation = readRemediation(envelope.remediation) ?? readRemediation(parsed.remediation)
  if (remediation !== undefined) failure.remediation = remediation
  const rejections = readRejections(envelope.details) ?? readRejections(parsed.details)
  if (rejections !== undefined) failure.rejections = rejections
  const details = isRecord(envelope.details) ? envelope.details : isRecord(parsed.details) ? parsed.details : undefined
  if (details !== undefined && typeof details.requested_provider_id === 'string') {
    failure.requestedProviderId = details.requested_provider_id
  }
  return failure
}
