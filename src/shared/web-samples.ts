/**
 * 预置样例页（P17）：两份自包含 HTML，供批注联调与模型调版使用。
 *
 * 由 `scripts/gen-web-samples.mjs` 生成，请勿手改；改版式后重跑脚本。
 * 与生成链同源（同一个 `buildPageHtml`），单测锁住"自包含、有 h1、无外链"。
 */

/** 一份样例页。 */
export interface WebSample {
  id: string
  name: string
  html: string
}

export const WEB_SAMPLES: readonly WebSample[] = [
  {
    id: "swiss-demo",
    name: "瑞士风 · 季度复盘",
    html: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=1240"><title>季度复盘：三条主线与一次取舍</title><style>
:root{--bg:#ffffff;--fg:#0b0b0c;--muted:#6b6b70;--accent:#1d4ed8;--line:#e8e8ea}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font-family:"Helvetica Neue", "Inter", system-ui, sans-serif;-webkit-font-smoothing:antialiased}
.page{width:1240px;margin:0 auto;padding:96px 72px 120px}
.kicker{font-size:13px;letter-spacing:.22em;text-transform:uppercase;color:var(--muted);margin:0 0 28px}
h1{font-family:"Helvetica Neue", "Inter", system-ui, sans-serif;font-size:64px;line-height:1.08;letter-spacing:-.02em;margin:0 0 20px;max-width:18ch}
.lede{font-size:19px;line-height:1.7;color:var(--muted);max-width:52ch;margin:0 0 56px}
.rule{height:1px;background:var(--line);margin:0 0 56px}
.sec{display:grid;grid-template-columns:56px 1fr;column-gap:24px;padding:28px 0;border-top:1px solid var(--line)}
.sec:last-of-type{border-bottom:1px solid var(--line)}
.no{font-size:12px;letter-spacing:.12em;color:var(--accent);padding-top:8px}
h2{font-size:26px;line-height:1.3;margin:0 0 10px;font-weight:600}
.body{font-size:16px;line-height:1.75;color:var(--muted);max-width:68ch;margin:0}
.cta{display:inline-block;margin-top:44px;padding:12px 22px;border:1px solid var(--fg);color:var(--fg);text-decoration:none;font-size:15px;letter-spacing:.02em}
@media print{body{background:#fff}.cta{border-color:#000}}
</style></head><body data-style="swiss"><main class="page"><p class="kicker">QUARTERLY REVIEW · 2026 Q4</p><h1>季度复盘：三条主线与一次取舍</h1><p class="lede">把结论放在最前面：增长来自交付节奏，而不是新增人力。下面三节分别说明做了什么、放弃了什么、下一季先动哪一处。</p><div class="rule"></div><section class="sec"><span class="no">01</span><h2>结论先行：节奏比人手更重要</h2><p class="body">本季度把需求评审从每周两次压到一次，平均交付周期从 11.4 天降到 7.2 天。新增人力为零，产能提升来自等待时间的减少。</p></section><section class="sec"><span class="no">02</span><h2>三条主线的真实进展</h2><p class="body">主线一完成结算链路的灰度，灰度期错误率 0.31%；主线二把导出耗时从 48 秒降到 9 秒；主线三只完成了设计稿，没有进入开发。</p></section><section class="sec"><span class="no">03</span><h2>主动放弃的两件事</h2><p class="body">放弃了个性化推荐的第一版，因为样本量不足以支撑结论；放弃了移动端改版，因为与结算链路的灰度窗口冲突。</p></section><section class="sec"><span class="no">04</span><h2>下一季的第一个动作</h2><p class="body">下一季先做一件事：把批注到修改的闭环跑通。它是所有内容型交付的共同瓶颈，先修它，再谈扩量。</p></section><a class="cta" href="#start">下载完整复盘</a></main></body></html>`,
  },
  {
    id: "editorial-demo",
    name: "编辑部 · 产品笔记",
    html: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=1180"><title>山野之间：一份慢下来的产品笔记</title><style>
:root{--bg:#fbfaf7;--fg:#141414;--muted:#5c5a55;--accent:#c2410c;--line:#e6e2da}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font-family:"Source Han Sans SC", "PingFang SC", system-ui, sans-serif;-webkit-font-smoothing:antialiased}
.page{width:1180px;margin:0 auto;padding:96px 72px 120px}
.kicker{font-size:13px;letter-spacing:.22em;text-transform:uppercase;color:var(--muted);margin:0 0 28px}
h1{font-family:"Source Han Serif SC", "Songti SC", Georgia, serif;font-size:64px;line-height:1.08;letter-spacing:-.02em;margin:0 0 20px;max-width:18ch}
.lede{font-size:19px;line-height:1.7;color:var(--muted);max-width:52ch;margin:0 0 56px}
.rule{height:1px;background:var(--line);margin:0 0 56px}
.sec{display:grid;grid-template-columns:56px 1fr;column-gap:24px;padding:28px 0;border-top:1px solid var(--line)}
.sec:last-of-type{border-bottom:1px solid var(--line)}
.no{font-size:12px;letter-spacing:.12em;color:var(--accent);padding-top:8px}
h2{font-size:26px;line-height:1.3;margin:0 0 10px;font-weight:600}
.body{font-size:16px;line-height:1.75;color:var(--muted);max-width:68ch;margin:0}
.cta{display:inline-block;margin-top:44px;padding:12px 22px;border:1px solid var(--fg);color:var(--fg);text-decoration:none;font-size:15px;letter-spacing:.02em}
@media print{body{background:#fff}.cta{border-color:#000}}
</style></head><body data-style="editorial"><main class="page"><p class="kicker">FIELD NOTES · NO.07</p><h1>山野之间：一份慢下来的产品笔记</h1><p class="lede">我们花了三个月，只做了一件小事：让用户在第一次打开时，不用读说明书。这篇笔记记录三个决定，以及它们各自的代价。</p><div class="rule"></div><section class="sec"><span class="no">01</span><h2>把说明收进界面</h2><p class="body">原来的引导有七步，每一步都在解释上一步。改版后只剩一句提示，其余交给界面的形状去表达。完成率从 38% 升到 71%。</p></section><section class="sec"><span class="no">02</span><h2>删掉一半的入口</h2><p class="body">首页入口从 12 个减到 5 个，被删掉的七个并没有消失，而是收进了「更多」。三个月里，「更多」的打开率只有 4%。</p></section><section class="sec"><span class="no">03</span><h2>允许用户什么都不做</h2><p class="body">空状态不再催促创建，只给一个示例和一句「可以先看看」。首日留存没有下降，第二天的主动创建反而多了 9%。</p></section><section class="sec"><span class="no">04</span><h2>留下的问题</h2><p class="body">还有两个问题没解决：示例内容更新太慢，以及批注之后找不到修改入口。它们被写进了下一季的第一条待办。</p></section><a class="cta" href="#start">继续读下一篇</a></main></body></html>`,
  },
]

/**
 * 按 id 取样例；未命中返回 undefined（调用方据此提示，不静默打开空页）。
 *
 * @param id - 样例 id（`swiss-demo` / `editorial-demo`）。
 */
export function findWebSample(id: string): WebSample | undefined {
  return WEB_SAMPLES.find(sample => sample.id === id)
}
