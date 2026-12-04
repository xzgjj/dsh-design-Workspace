/**
 * 帧 id 白名单：`frm-` + 8..32 位小写字母数字。
 *
 * 帧 id 会参与 `frames/<id>.json` 的路径拼接与删除（`PptService.fileOf`），
 * 与 `PROJECT_ID_PATTERN` 同理只留一份，路由 / 服务 / CLI 共用。
 * 生成规则：`frm-` + UUID 去连字符取前 12 位。
 */
export const FRAME_ID_PATTERN = /^frm-[a-z0-9]{8,32}$/
