/**
 * Incremental reader for the `reply` field of the planner's JSON answer.
 *
 * The model answers with `{"reply": "...", "ops": [...]}`. Waiting for the
 * closing brace before showing anything makes the page feel dead for several
 * seconds, so this extractor walks the token stream and emits the reply string
 * as it decodes — escape sequences included, partial chunks included. The final
 * parsed answer stays authoritative; callers replace the live draft with it.
 */
export class ReplyExtractor {
  private raw = ''
  private scan = 0
  private valueStart = -1
  private cursor = 0
  private closed = false

  /**
   * Feed one model delta.
   *
   * @param chunk - raw text delta from the model stream.
   * @returns newly decoded reply text (usually a few characters).
   */
  push(chunk: string): string {
    if (this.closed) return ''
    this.raw += chunk
    if (this.valueStart < 0) {
      const match = /"reply"\s*:\s*"/.exec(this.raw.slice(this.scan))
      if (match === null) {
        // Keep the scan window small: re-scanning the whole answer on every
        // delta would grow quadratically on long plans.
        this.scan = Math.max(0, this.raw.length - 64)
        return ''
      }
      this.valueStart = this.scan + match.index + match[0].length
      this.cursor = this.valueStart
    }

    let out = ''
    let index = this.cursor
    while (index < this.raw.length) {
      const char = this.raw[index] as string
      if (char === '"') {
        this.closed = true
        this.cursor = index + 1
        return out
      }
      if (char !== '\\') {
        out += char
        index += 1
        continue
      }
      const next = this.raw[index + 1]
      if (next === undefined) break
      if (next === 'u') {
        const hex = this.raw.slice(index + 2, index + 6)
        if (hex.length < 4) break
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
          this.closed = true
          this.cursor = index
          return out
        }
        out += String.fromCharCode(Number.parseInt(hex, 16))
        index += 6
        continue
      }
      const decoded = ESCAPES[next]
      if (decoded === undefined) {
        this.closed = true
        this.cursor = index
        return out
      }
      out += decoded
      index += 2
    }
    this.cursor = index
    return out
  }

  /** Stop decoding; later pushes are ignored. */
  finish(): void {
    this.closed = true
  }
}

const ESCAPES: Readonly<Record<string, string>> = {
  '"': '"',
  '\\': '\\',
  '/': '/',
  b: '\b',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t',
}
