/**
 * 语言包（扁平键，键集合必须与 locale-zh/locale-en 对侧一致）。
 *
 * 主表按界面区域拆成两片，再与画布语言包合并；键互不重叠，合并顺序不影响结果。
 */

import { PART as SHELL } from './locale-zh-shell.js'
import { PART as SETTINGS } from './locale-zh-settings.js'
import { CANVAS_ZH } from './canvas/locale.js'

const BASE_ZH = { ...SHELL, ...SETTINGS }

/** 画布那片单独成模块（守住 400 行门限）；合并时画布在后，键不重叠故无覆盖风险。 */
export const ZH: Record<string, string> = { ...BASE_ZH, ...CANVAS_ZH }
