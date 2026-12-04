/**
 * 插件设置落盘（P6 F4）：`<dataDir>/settings.json` 一份，整份归一化后原子替换。
 *
 * 写用 tmp + rename：断电或并发写只会留下旧的完整文件，不会出现半截 JSON。
 */

import { access, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { dirname, join } from 'node:path'

import { cloneSettings, DEFAULT_SETTINGS, normalizeSettings, type PluginSettings } from '../../shared/settings.js'
import { DesDesignError } from '../errors.js'
import { assertExportDir } from '../storage/export-dest.js'

/** 项目保存根必须是已存在、可写的绝对目录；空串表示回到默认目录。 */
async function assertSaveRoot(value: string): Promise<void> {
  const dir = assertExportDir(value)
  const info = await stat(dir).catch(() => null)
  if (info === null) throw new DesDesignError('BAD_REQUEST', `项目保存目录不存在：${dir}`)
  if (!info.isDirectory()) throw new DesDesignError('BAD_REQUEST', `项目保存位置不是目录：${dir}`)
  try {
    await access(dir, constants.W_OK)
  } catch {
    throw new DesDesignError('BAD_REQUEST', `项目保存目录不可写：${dir}`)
  }
}

/**
 * 设置读写服务。
 *
 * @param dataDir - 数据根。
 */
export class SettingsStore {
  constructor(private readonly dataDir: string) {}

  /** 设置文件路径。 */
  private get file(): string {
    return join(this.dataDir, 'settings.json')
  }

  /** 读设置；文件缺失或损坏都给缺省值，不抛。 */
  async read(): Promise<PluginSettings> {
    let parsed: unknown
    try {
      parsed = JSON.parse(await readFile(this.file, 'utf8')) as unknown
    } catch {
      // 首次运行没有文件、或文件被手改成非法 JSON：都按缺省值启动。
      return cloneSettings(DEFAULT_SETTINGS)
    }
    return normalizeSettings(parsed)
  }

  /**
   * 合并一份片段并落盘。
   *
   * @param patch - 只写想改的字段；未出现的字段沿用当前值。
   * @returns 落盘后的完整设置。
   */
  async patch(patch: unknown): Promise<PluginSettings> {
    const current = await this.read()
    const next = normalizeSettings(patch, current)
    // 保存根是"新建工程落点"，点错目录会直接影响后续写盘；先验存在与可写，再落配置。
    if (next.saveRoot.trim() !== '') await assertSaveRoot(next.saveRoot)
    await mkdir(dirname(this.file), { recursive: true })
    const temp = `${this.file}.tmp`
    await writeFile(temp, JSON.stringify(next, null, 2), 'utf8')
    await rename(temp, this.file)
    return next
  }
}
