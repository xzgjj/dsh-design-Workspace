/**
 * 工作区级自定义风格（本地 JSON）：颜色与字体，不碰引擎主题表。
 *
 * 存 `<dataDir>/ppt-themes.json`，只放用户自己起的名字与令牌；写到临时文件再改名，
 * 断电不会留下半截 JSON。主题 ID 只允许 `ws-` 前缀，避免和引擎主题撞名。
 */

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { DesDesignError } from '../errors.js'

export interface WorkspaceTheme {
  id: string
  name: string
  accent: string
  bg: string
  fg: string
  headingFont: string
  bodyFont: string
  createdAt: number
  updatedAt: number
}

export type ThemeInput = Omit<WorkspaceTheme, 'id' | 'createdAt' | 'updatedAt'>

const LIMIT = 24
const ID_SHAPE = /^ws-[a-z0-9][a-z0-9-]{1,31}$/
const COLOR = /^#[0-9a-fA-F]{6}$/
const FONT = /^[\w\u4e00-\u9fa5\- ,"']{1,80}$/

function fail(message: string): never {
  throw new DesDesignError('BAD_REQUEST', message)
}

/** 校验并归一；字段缺一即拒，避免写进半套令牌让画面花掉。 */
export function normalizeTheme(input: unknown): ThemeInput {
  if (typeof input !== 'object' || input === null) fail('主题必须是对象')
  const raw = input as Record<string, unknown>
  const name = typeof raw.name === 'string' ? raw.name.trim() : ''
  if (name === '' || name.length > 40) fail('主题名必填，且不超过 40 字')
  const colorOf = (key: string): string => {
    const value = raw[key]
    if (typeof value !== 'string' || !COLOR.test(value)) fail(`${key} 需要 #RRGGBB`)
    return value
  }
  const fontOf = (key: string): string => {
    const value = raw[key]
    if (typeof value !== 'string' || !FONT.test(value.trim())) fail(`${key} 不是合法字体栈`)
    return value.trim()
  }
  return { name, accent: colorOf('accent'), bg: colorOf('bg'), fg: colorOf('fg'), headingFont: fontOf('headingFont'), bodyFont: fontOf('bodyFont') }
}

export class ThemeStore {
  private readonly file: string
  private queue: Promise<unknown> = Promise.resolve()

  constructor(private readonly dataDir: string) {
    this.file = join(dataDir, 'ppt-themes.json')
  }

  /**
   * 列表；文件缺失或内容坏掉都当空表，只在"读不动"时把错误抛给路由。
   *
   * 坏 JSON 自愈是产品选择：用户宁可重新配一套，也不该因为半截文件打不开工作台；
   * 权限/IO 错误不当空表，否则会表现为"保存成功但永远读不到"。
   */
  async list(): Promise<WorkspaceTheme[]> {
    let text: string
    try {
      text = await readFile(this.file, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw new DesDesignError('INTERNAL', '风格文件读不动')
    }
    try {
      const parsed = JSON.parse(text) as { items?: WorkspaceTheme[] }
      return Array.isArray(parsed.items) ? parsed.items.filter(item => typeof item?.id === 'string') : []
    } catch {
      // 坏文件按空表处理，下一次写入会整体覆盖；无需保留半截内容。
      return []
    }
  }

  /**
   * 新建一个主题。
   *
   * @param input - 颜色与字体令牌。
   * @throws DesDesignError `BAD_REQUEST` 字段不合法或超出数量上限。
   */
  async create(input: unknown): Promise<WorkspaceTheme> {
    const values = normalizeTheme(input)
    return this.serialize(async () => {
      const items = await this.list()
      if (items.length >= LIMIT) fail(`最多保存 ${LIMIT} 套自定义风格，请先删掉不用的`)
      const now = Date.now()
      const theme: WorkspaceTheme = { ...values, id: `ws-${now.toString(36)}-${items.length.toString(36)}`, createdAt: now, updatedAt: now }
      await this.write([...items, theme])
      return theme
    })
  }

  /**
   * 更新：不存在即 `NOT_FOUND`。
   *
   * @param id - `ws-` 开头的主题 id。
   * @param input - 与新建同形的令牌。
   */
  async update(id: string, input: unknown): Promise<WorkspaceTheme> {
    if (!ID_SHAPE.test(id)) fail('主题 id 不合法')
    const values = normalizeTheme(input)
    return this.serialize(async () => {
      const items = await this.list()
      const index = items.findIndex(item => item.id === id)
      if (index === -1) throw new DesDesignError('NOT_FOUND', '主题不存在')
      const next = { ...items[index]!, ...values, updatedAt: Date.now() }
      items[index] = next
      await this.write(items)
      return next
    })
  }

  /** 删除：不存在也按成功（幂等）。 */
  async remove(id: string): Promise<{ deleted: boolean }> {
    if (!ID_SHAPE.test(id)) fail('主题 id 不合法')
    return this.serialize(async () => {
      const items = await this.list()
      const kept = items.filter(item => item.id !== id)
      if (kept.length !== items.length) await this.write(kept)
      return { deleted: kept.length !== items.length }
    })
  }

  /** 串行化写，避免两次点击互相覆盖。 */
  private serialize<T>(run: () => Promise<T>): Promise<T> {
    const next = this.queue.then(run, run)
    this.queue = next.catch(() => undefined)
    return next
  }

  private async write(items: WorkspaceTheme[]): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true })
    const temp = `${this.file}.tmp`
    await writeFile(temp, `${JSON.stringify({ version: 1, items }, null, 2)}\n`, 'utf8')
    await rename(temp, this.file)
  }
}
