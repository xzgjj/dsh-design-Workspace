/**
 * 图文卡片真渲染（P22）：计划 → 一份可直接打开/导出的 HTML。
 *
 * 复用 guizang 的版式配方与语义令牌（纸 / 墨 / 强调 / 强调上文字），
 * 但不引入其模板与脚本：产物是**纯 HTML + 内联 CSS**，无 JS、无外链，
 * 因此能离线打开、能被外部截图、也能直接进导出目录。
 *
 * 所有尺寸按画幅预设的真实像素出，打印时 `@page` 与卡片同尺寸，避免"截图再裁"。
 */

import { CARD_PRESETS, CARD_THEMES, type CardPlan, type CardPlanItem } from './card-plan.js'

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] ?? char))
}

function linesOf(body: string): string[] {
  return body.split(/\n+/).map(line => line.trim()).filter(line => line !== '')
}

function itemOf(text: string): string {
  return `<li>${escapeHtml(text)}</li>`
}

/** 对比版式：优先按「左｜右」拆两列，缺分隔符时按行切成前后两半。 */
function columnsOf(lines: string[]): [string[], string[]] {
  const pairs = lines.map(line => line.split(/[｜|]/).map(part => part.trim())).filter(parts => parts.length >= 2)
  if (pairs.length > 0) {
    return [pairs.map(parts => parts[0] ?? ''), pairs.map(parts => parts[1] ?? '')]
  }
  const half = Math.ceil(lines.length / 2)
  return [lines.slice(0, half), lines.slice(half)]
}

function coverHtml(item: CardPlanItem): string {
  const sub = item.body === '' ? '' : `<p class="card__sub">${escapeHtml(item.body)}</p>`
  return `<div class="card__kicker">封面</div><h1 class="card__title card__title--hero">${escapeHtml(item.title)}</h1><div class="card__rule"></div>${sub}`
}

function pointHtml(item: CardPlanItem, index: number): string {
  const list = linesOf(item.body)
  const bullets = list.length === 0 ? '' : `<ul class="card__bullets">${list.map(itemOf).join('')}</ul>`
  return `<div class="card__index">${String(index + 1).padStart(2, '0')}</div><h2 class="card__title">${escapeHtml(item.title)}</h2>${bullets}`
}

function comparisonHtml(item: CardPlanItem): string {
  const [left, right] = columnsOf(linesOf(item.body))
  return `<h2 class="card__title">${escapeHtml(item.title)}</h2><div class="card__cols"><div class="card__col"><span class="card__col-label">A</span><ul>${left.map(itemOf).join('')}</ul></div><div class="card__col card__col--accent"><span class="card__col-label">B</span><ul>${right.map(itemOf).join('')}</ul></div></div>`
}

function checklistHtml(item: CardPlanItem): string {
  const list = linesOf(item.body)
  const rows = list.map(line => `<li><span class="card__check">✓</span>${escapeHtml(line)}</li>`).join('')
  return `<h2 class="card__title">${escapeHtml(item.title)}</h2><ul class="card__checklist">${rows}</ul>`
}

function quoteHtml(item: CardPlanItem): string {
  const source = item.title === '' ? '' : `<figcaption class="card__source">— ${escapeHtml(item.title)}</figcaption>`
  return `<figure class="card__quote"><blockquote>${escapeHtml(item.body)}</blockquote>${source}</figure>`
}

function endHtml(item: CardPlanItem): string {
  return `<div class="card__kicker">收尾</div><h2 class="card__title card__title--end">${escapeHtml(item.title)}</h2>${item.body === '' ? '' : `<p class="card__sub">${escapeHtml(item.body)}</p>`}`
}

/** 单张卡片的外壳；`image` 只作为背景证据层，不遮文字。 */
function cardHtml(item: CardPlanItem, index: number): string {
  const inner = item.layout === 'cover' ? coverHtml(item)
    : item.layout === 'comparison' ? comparisonHtml(item)
      : item.layout === 'checklist' ? checklistHtml(item)
        : item.layout === 'quote' ? quoteHtml(item)
          : item.layout === 'end' ? endHtml(item)
            : pointHtml(item, index)
  const image = item.image === undefined ? '' : `<img class="card__image" src="${escapeHtml(item.image)}" alt="">`
  const foot = item.footnote === undefined ? '' : `<div class="card__foot">${escapeHtml(item.footnote)}</div>`
  return `<section class="card" data-layout="${item.layout}">${image}<div class="card__inner">${inner}</div>${foot}</section>`
}

/** 版式 CSS：全部相对画幅宽度换算，换画幅不改样式。 */
const LAYOUT_CSS = `
*{box-sizing:border-box;margin:0;padding:0}
body{background:#888;display:flex;flex-direction:column;align-items:center;gap:24px;padding:24px}
.deck{display:flex;flex-direction:column;gap:24px}
.card{position:relative;width:var(--w);height:var(--h);background:var(--paper);color:var(--ink);
  padding:calc(var(--w) * 0.075);overflow:hidden;display:flex;flex-direction:column;justify-content:flex-end;
  font-family:"Noto Serif SC","Songti SC","Source Han Serif SC",serif}
.card__image{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.24}
.card__inner{position:relative;z-index:1}
.card__kicker{font-size:calc(var(--w) * 0.022);letter-spacing:.18em;color:var(--accent-ink);margin-bottom:calc(var(--w) * 0.02)}
.card__title{font-size:calc(var(--w) * 0.062);line-height:1.22;font-weight:700;letter-spacing:-.01em}
.card__title--hero{font-size:calc(var(--w) * 0.095);line-height:1.12}
.card__title--end{font-size:calc(var(--w) * 0.075)}
.card__rule{width:calc(var(--w) * 0.14);height:calc(var(--w) * 0.008);background:var(--accent);margin:calc(var(--w) * 0.03) 0}
.card__sub{font-size:calc(var(--w) * 0.03);line-height:1.6;margin-top:calc(var(--w) * 0.02);color:var(--ink);opacity:.86}
.card__index{font-size:calc(var(--w) * 0.02);letter-spacing:.2em;color:var(--accent-ink);margin-bottom:calc(var(--w) * 0.018)}
.card__bullets,.card__checklist{list-style:none;margin-top:calc(var(--w) * 0.028)}
.card__bullets li{font-size:calc(var(--w) * 0.03);line-height:1.7;padding-left:calc(var(--w) * 0.028);position:relative}
.card__bullets li::before{content:"";position:absolute;left:0;top:.62em;width:calc(var(--w) * 0.012);height:calc(var(--w) * 0.012);background:var(--accent)}
.card__checklist li{font-size:calc(var(--w) * 0.028);line-height:1.8;display:flex;gap:calc(var(--w) * 0.016)}
.card__check{color:var(--accent-ink);font-weight:700}
.card__cols{display:grid;grid-template-columns:1fr 1fr;gap:calc(var(--w) * 0.03);margin-top:calc(var(--w) * 0.03)}
.card__col{border-top:calc(var(--w) * 0.004) solid var(--ink);padding-top:calc(var(--w) * 0.018)}
.card__col--accent{border-top-color:var(--accent)}
.card__col-label{font-size:calc(var(--w) * 0.018);letter-spacing:.16em;color:var(--accent-ink)}
.card__col ul{list-style:none;margin-top:calc(var(--w) * 0.014)}
.card__col li{font-size:calc(var(--w) * 0.026);line-height:1.65}
.card__quote blockquote{font-size:calc(var(--w) * 0.05);line-height:1.45;font-weight:600}
.card__quote blockquote::before{content:"“";color:var(--accent);font-size:calc(var(--w) * 0.08);line-height:0;vertical-align:-.2em}
.card__source{display:block;margin-top:calc(var(--w) * 0.028);font-size:calc(var(--w) * 0.024);color:var(--ink);opacity:.7}
.card__foot{position:absolute;left:calc(var(--w) * 0.075);right:calc(var(--w) * 0.075);bottom:calc(var(--w) * 0.045);
  font-size:calc(var(--w) * 0.018);letter-spacing:.1em;color:var(--ink);opacity:.6;border-top:1px solid var(--ink);padding-top:calc(var(--w) * 0.012)}
@media print{body{background:none;padding:0;gap:0}.deck{gap:0}.card{break-after:page}}
`

/**
 * 渲染一整组卡片。
 *
 * @param plan - 已归一化的计划（见 `normalizeCardPlan`）。
 * @returns 完整 HTML（含 `@page` 尺寸）；同一输入必得同一输出。
 */
export function renderCardDeck(plan: CardPlan): string {
  const preset = CARD_PRESETS[plan.aspect]
  const theme = CARD_THEMES[plan.theme] ?? CARD_THEMES['ink-classic']
  const vars = `--w:${preset.width}px;--h:${preset.height}px;--paper:${theme.paper};--ink:${theme.ink};--accent:${theme.accent};--accent-ink:${theme.accentInk};--on-accent:${theme.onAccent}`
  const cards = plan.cards.map((item, index) => cardHtml(item, index)).join('\n')
  return `<!doctype html>
<html lang="zh-CN" data-theme="${plan.theme}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(plan.title)}</title>
<style>@page{size:${preset.width}px ${preset.height}px;margin:0}:root{${vars}}${LAYOUT_CSS}</style>
</head><body><main class="deck" data-aspect="${plan.aspect}" data-theme="${plan.theme}">
${cards}
</main></body></html>
`
}
