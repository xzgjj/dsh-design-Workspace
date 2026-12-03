/**
 * Drop-file intake for the workbench composer.
 *
 * A browser cannot expose an absolute path for a dropped `File` in the DSH
 * renderer, so the page streams the bytes back to its own trusted Host. The Host
 * writes one copy under `<dataDir>/imports` and returns a local absolute path;
 * the composer inserts that path as an `@mention`, which the agent can hand to
 * REA or read with its tools. Any extension is accepted — `.exe` included.
 *
 * The intake is deliberately memory-frugal: one import at a time, and the
 * base64 payload is decoded in 4-character-aligned slices straight into the
 * destination file. A 64 MiB drop therefore never materialises a second full
 * `Buffer`, and two concurrent drops cannot multiply the peak.
 */

import { mkdir, open, rm } from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import { extname, join } from 'node:path'

import { ERROR_CODES, MAX_DROP_FILE_BYTES, ReaError } from '../shared/contract.js'
import type { ImportedFileView } from '../shared/contract.js'

/** Decode slice size in base64 characters (4-char aligned, ~24 KiB of bytes). */
const DECODE_CHUNK = 32 * 1024

/** One import at a time; the endpoint is the only writer of `imports/`. */
let importBusy = false

/** Whether an import currently owns the single slot (status/debug aid). */
export function importInProgress(): boolean {
  return importBusy
}

/** Decode and persist one dropped file, exclusively, under `imports/`. */
export async function saveDroppedFile(
  dataDir: string,
  name: unknown,
  base64: unknown,
  maxBytes = MAX_DROP_FILE_BYTES,
): Promise<ImportedFileView> {
  if (typeof name !== 'string' || typeof base64 !== 'string') {
    throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'name and data must be strings')
  }
  // One drop at a time: two 64 MiB payloads would otherwise hold two decode
  // peaks at once, which is exactly the transient the audit measured.
  if (importBusy) {
    throw new ReaError(ERROR_CODES.JOB_LIMIT, 'another file import is in progress')
  }
  importBusy = true
  try {
    return await persistDroppedFile(dataDir, name, base64, maxBytes)
  } finally {
    importBusy = false
  }
}

async function persistDroppedFile(
  dataDir: string,
  name: string,
  base64: string,
  maxBytes: number,
): Promise<ImportedFileView> {
  const safeName = sanitizeName(name)
  // Reject an obviously oversized payload before copying it a second time.
  if (base64.length > Math.ceil(maxBytes * 4 / 3) + 16) {
    throw new ReaError(
      ERROR_CODES.PAYLOAD_TOO_LARGE,
      `the dropped file exceeds ${String(maxBytes)} bytes`,
    )
  }
  const compact = /\s/.test(base64) ? base64.replace(/\s/g, '') : base64
  if (compact === '' || compact.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(compact)) {
    throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'file data is not valid base64')
  }

  const dir = join(dataDir, 'imports')
  await mkdir(dir, { recursive: true })
  const stem = `drea-${String(Date.now())}`
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const suffix = attempt === 0 ? '' : `-${String(attempt)}`
    const file = `${stem}${suffix}-${safeName}`
    const path = join(dir, file)
    let handle: FileHandle
    try {
      handle = await open(path, 'wx')
    } catch (error) {
      if ((error as { code?: unknown }).code === 'EEXIST') continue
      throw error
    }
    try {
      let written = 0
      for (let offset = 0; offset < compact.length; offset += DECODE_CHUNK) {
        const slice = compact.slice(offset, offset + DECODE_CHUNK)
        const bytes = Buffer.from(slice, 'base64')
        written += bytes.length
        if (written > maxBytes) {
          throw new ReaError(
            ERROR_CODES.PAYLOAD_TOO_LARGE,
            `the dropped file exceeds ${String(maxBytes)} bytes`,
          )
        }
        await handle.write(bytes)
      }
      if (written === 0) {
        throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'the dropped file is empty')
      }
      await handle.close()
      return { path, name: safeName, bytes: written }
    } catch (error) {
      await handle.close().catch(() => undefined)
      await rm(path, { force: true }).catch(() => undefined)
      throw error
    }
  }
  throw new ReaError(ERROR_CODES.INTERNAL, 'could not allocate a unique import name')
}

/** Keep a base name that is safe on Windows and bounded in length. */
function sanitizeName(name: string): string {
  const base = (name.split(/[\\/]/).pop() ?? '').trim()
  const cleaned = base
    // biome-ignore lint/suspicious/noControlCharactersInRegex: NUL and control bytes must be replaced in Windows file names.
    .replace(/[\u0000-\u001f<>:"|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^\.+/, '')
    // Windows drops trailing dots/spaces during normalization; strip them
    // before write so the returned path is the path that actually exists.
    .replace(/[. ]+$/, '')
  if (cleaned === '' || cleaned === '_') return 'file'
  const ext = extname(cleaned).slice(0, 24)
  let stemBase = ext === '' ? cleaned : cleaned.slice(0, -ext.length)
  stemBase = stemBase.replace(/[. ]+$/, '')
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(stemBase)) stemBase = `_${stemBase}`
  const stem = stemBase.slice(0, Math.max(1, 180 - ext.length))
  return `${stem}${ext}`
}
