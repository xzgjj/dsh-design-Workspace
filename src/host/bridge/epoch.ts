/**
 * 策略纪元（gate epoch）。
 *
 * 只把"影响能力的字段"折成指纹：总开关、运输方式、白名单、写类总闸与限额。
 * 会话与界面拿它比对，就能如实说出"这个会话是否已经刷新到最新策略"，
 * 而不是假设 fs.watch 一定送达。
 */

import { createHash } from 'node:crypto'

import type { BridgeSettings } from '../../shared/settings.js'

/**
 * 计算策略指纹。
 *
 * @param bridge - 归一化后的桥设置。
 * @returns 12 位十六进制；同一份设置必得同一结果。
 */
export function bridgeEpoch(bridge: BridgeSettings): string {
  const allow = Object.keys(bridge.allow)
    .sort()
    .map(id => `${id}:${bridge.allow[id] === true ? 1 : 0}`)
    .join(',')
  const payload = [
    bridge.enabled ? 1 : 0,
    bridge.transport,
    allow,
    bridge.allowWrite ? 1 : 0,
    bridge.timeoutMs,
    bridge.maxResultBytes,
    bridge.idleExitMinutes,
  ].join('|')
  return createHash('sha256').update(payload).digest('hex').slice(0, 12)
}
