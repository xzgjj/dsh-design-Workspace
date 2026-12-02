/**
 * 作品库业务层：登记/移出/重定位；路径校验与错误码在这里收口。
 */

import type { Work } from '../../shared/contract.js'
import { isRecord } from '../../shared/guards.js'
import { DesDesignError } from '../errors.js'
import { addLibraryItem, listLibrary, relinkLibraryItem, removeLibraryItem } from '../repository/library-repo.js'

function required(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw new DesDesignError('BAD_REQUEST', `${label}不能为空`)
  return value.trim()
}

function translate(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error)
  if (message.startsWith('BAD_REQUEST')) throw new DesDesignError('BAD_REQUEST', message.slice('BAD_REQUEST:'.length))
  if (message.startsWith('NOT_FOUND')) throw new DesDesignError('NOT_FOUND', message.slice('NOT_FOUND:'.length))
  throw error
}

/** 作品库服务。 */
export class LibraryService {
  constructor(private readonly dataDir: string) {}

  /** 列表：读取时实时计算 missing。 */
  async list(): Promise<Work[]> {
    return listLibrary(this.dataDir)
  }

  /** 登记；`id` 可复用旧库 id。 */
  async add(body: unknown): Promise<Work> {
    if (!isRecord(body)) throw new DesDesignError('BAD_REQUEST', '请求体必须是对象')
    try {
      return await addLibraryItem(this.dataDir, {
        id: typeof body.id === 'string' ? body.id : undefined,
        root: required(body.root, 'root'),
        entry: required(body.entry, 'entry'),
        kind: body.kind as Work['kind'] | undefined,
        skill: typeof body.skill === 'string' ? body.skill : '',
        title: typeof body.title === 'string' ? body.title : undefined,
        theme: typeof body.theme === 'string' ? body.theme : undefined,
        column: typeof body.column === 'string' ? body.column : undefined,
        note: typeof body.note === 'string' ? body.note : undefined,
      })
    } catch (error) {
      translate(error)
    }
  }

  /** 移出。 */
  async remove(id: string): Promise<{ id: string; removed: true }> {
    try {
      await removeLibraryItem(this.dataDir, id)
      return { id, removed: true }
    } catch (error) {
      translate(error)
    }
  }

  /** 重新定位。 */
  async relink(id: string, body: unknown): Promise<Work> {
    if (!isRecord(body)) throw new DesDesignError('BAD_REQUEST', '请求体必须是对象')
    try {
      return await relinkLibraryItem(this.dataDir, id, required(body.root, 'root'), required(body.entry, 'entry'))
    } catch (error) {
      translate(error)
    }
  }
}
