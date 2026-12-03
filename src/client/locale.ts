/**
 * 客户端文案入口：中英各一份，键集合必须一一对应。
 *
 * 宿主 `locale.register` 只认点号扁平键；嵌套对象会直接显示 key，
 * 所以这里不提供嵌套版本，`locale/*.json` 只给插件市场展示。
 */

export { ZH } from './locale-zh.js'
export { EN } from './locale-en.js'
