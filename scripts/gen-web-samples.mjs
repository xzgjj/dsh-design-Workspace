/**
 * 生成两套预置样例页（P17）。
 *
 * 样例页必须与真实生成链同源：这里调用 `buildPageHtml`（lib 产物），
 * 冻结成 `src/shared/web-samples.ts`。改版式或配色时重跑本脚本即可，
 * 不要手改生成文件——单测会比较样例与生成器口径。
 *
 * 用法：npm run build && node scripts/gen-web-samples.mjs
 */

import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { buildPageHtml } from '../lib/host/index.js'

const OUT = fileURLToPath(new URL('../src/shared/web-samples.ts', import.meta.url))

const SAMPLES = [
  {
    id: 'swiss-demo',
    name: '瑞士风 · 季度复盘',
    brief: {
      title: '季度复盘：三条主线与一次取舍',
      kicker: 'QUARTERLY REVIEW · 2026 Q4',
      lede: '把结论放在最前面：增长来自交付节奏，而不是新增人力。下面三节分别说明做了什么、放弃了什么、下一季先动哪一处。',
      sections: ['结论先行：节奏比人手更重要', '三条主线的真实进展', '主动放弃的两件事', '下一季的第一个动作'],
      bodies: [
        '本季度把需求评审从每周两次压到一次，平均交付周期从 11.4 天降到 7.2 天。新增人力为零，产能提升来自等待时间的减少。',
        '主线一完成结算链路的灰度，灰度期错误率 0.31%；主线二把导出耗时从 48 秒降到 9 秒；主线三只完成了设计稿，没有进入开发。',
        '放弃了个性化推荐的第一版，因为样本量不足以支撑结论；放弃了移动端改版，因为与结算链路的灰度窗口冲突。',
        '下一季先做一件事：把批注到修改的闭环跑通。它是所有内容型交付的共同瓶颈，先修它，再谈扩量。',
      ],
      styleId: 'swiss',
      cta: '下载完整复盘',
    },
  },
  {
    id: 'editorial-demo',
    name: '编辑部 · 产品笔记',
    brief: {
      title: '山野之间：一份慢下来的产品笔记',
      kicker: 'FIELD NOTES · NO.07',
      lede: '我们花了三个月，只做了一件小事：让用户在第一次打开时，不用读说明书。这篇笔记记录三个决定，以及它们各自的代价。',
      sections: ['把说明收进界面', '删掉一半的入口', '允许用户什么都不做', '留下的问题'],
      bodies: [
        '原来的引导有七步，每一步都在解释上一步。改版后只剩一句提示，其余交给界面的形状去表达。完成率从 38% 升到 71%。',
        '首页入口从 12 个减到 5 个，被删掉的七个并没有消失，而是收进了「更多」。三个月里，「更多」的打开率只有 4%。',
        '空状态不再催促创建，只给一个示例和一句「可以先看看」。首日留存没有下降，第二天的主动创建反而多了 9%。',
        '还有两个问题没解决：示例内容更新太慢，以及批注之后找不到修改入口。它们被写进了下一季的第一条待办。',
      ],
      styleId: 'editorial',
      cta: '继续读下一篇',
    },
  },
]

function render() {
  const rows = SAMPLES.map(sample => {
    const html = buildPageHtml(sample.brief)
    return `  {\n    id: ${JSON.stringify(sample.id)},\n    name: ${JSON.stringify(sample.name)},\n    html: \`${html}\`,\n  },`
  }).join('\n')
  return `/**
 * 预置样例页（P17）：两份自包含 HTML，供批注联调与模型调版使用。
 *
 * 由 \`scripts/gen-web-samples.mjs\` 生成，请勿手改；改版式后重跑脚本。
 * 与生成链同源（同一个 \`buildPageHtml\`），单测锁住"自包含、有 h1、无外链"。
 */

/** 一份样例页。 */
export interface WebSample {
  id: string
  name: string
  html: string
}

export const WEB_SAMPLES: readonly WebSample[] = [
${rows}
]

/**
 * 按 id 取样例；未命中返回 undefined（调用方据此提示，不静默打开空页）。
 *
 * @param id - 样例 id（\`swiss-demo\` / \`editorial-demo\`）。
 */
export function findWebSample(id: string): WebSample | undefined {
  return WEB_SAMPLES.find(sample => sample.id === id)
}
`
}

await writeFile(OUT, render(), 'utf8')
process.stdout.write(`wrote ${OUT} (${String(SAMPLES.length)} samples)\n`)
