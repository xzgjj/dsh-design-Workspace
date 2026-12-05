/**
 * 对话页样式（`dsdc-` 前缀）。
 *
 * 两态：欢迎态垂直居中（Hero + 输入器），对话态输入器沉底、正文贴顶。
 * 过程链（`dsdc-chain-`）默认折叠，运行中展开；行明细用原生 `details`。
 * 全站纯白、1px 线、无渐变、无投影；蓝色只出现在焦点环。
 *
 * 正文按分节拆到三个分片：单文件超过 400 行门限，且 CSS 只能顺序拼接
 * （后写的规则覆盖前面的），所以拆片不拆顺序。
 */

import { CSS as BASE } from './style-conversation-base.js'
import { CSS as COMPOSER } from './style-conversation-composer.js'
import { CSS as PANELS } from './style-conversation-panels.js'

export const CONVERSATION_CSS = `${BASE}${COMPOSER}${PANELS}`
