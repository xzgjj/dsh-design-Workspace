/**
 * 宿主接缝（host seam）：本插件对 vendor 契约的唯一类型入口。
 *
 * 宿主 agent（dsh-rea）每升一版都可能改字段、改联合类型、改函数签名。
 * 把"我们认识的 vendor 形状"收敛在这一个文件里，升级时只改这里，
 * 其余代码看到的是稳定的别名。`rea-mount.ts` 是适配层，它自己直接读 vendor
 * 实现（把 HTTP 请求翻译成 vendor 调用），属于唯一例外。
 *
 * 约束：
 * 1. 除本文件与 `conversation/rea-mount.ts` 外，`src/host` 不再 import `vendor/rea`；
 * 2. 这里只导出**类型**；需要 vendor 的行为时走 rea-mount 暴露的函数；
 * 3. 新增导出前先问一句"宿主换版本时它会变吗"，会变的才放进来。
 */

export type { AgentFactoryLike } from '../vendor/rea/host/agent.js'
export type { NativeDirectoryPicker } from '../vendor/rea/host/folder-picker.js'
export type { ModelProviderView, ChatResponse, ModelCatalogView } from '../vendor/rea/shared/contract.js'
export type { LlmLike } from '../vendor/rea/host/chat.js'
