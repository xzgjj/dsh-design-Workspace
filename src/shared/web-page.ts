/**
 * 网页工位的真渲染（S1）：把 brief + 风格令牌编成一份**可截图的自包含 HTML**。
 *
 * 这里是纯函数，不碰文件系统、不调子进程 —— 便于单测，也让"缺 Playwright 时
 * 至少能出 HTML"这条降级链有确定结果。
 *
 * 反 AI 味（design-core 的核心口径）落在三处：
 * 1. 只用一种强调色，不做彩虹渐变与玻璃拟态；
 * 2. 排版先立层级（kicker / h1 / lede / section），不靠阴影堆质感；
 * 3. 留白按 8px 栅格，段落宽度限制在 68ch 以内。
 */

/** 风格预设；`id` 会写进 HTML，便于后续比对"换风格只换样式"。 */
export interface PageStyle {
  id: string
  label: string
  /** 底色 / 主文字 / 次文字 / 强调 / 细线。 */
  tokens: { bg: string; fg: string; muted: string; accent: string; line: string }
  /** 标题字体栈与正文字体栈分开，避免中文标题发虚。 */
  fonts: { display: string; body: string }
  /** 版心宽度（px）。 */
  measure: number
}

export const PAGE_STYLES: readonly PageStyle[] = [
  /** 编辑部：黑白纸感，衬线标题 + 无衬线正文，版心 1180。 */
  { id: 'editorial', label: '编辑部 · 黑白纸感', measure: 1180, tokens: { bg: '#fbfaf7', fg: '#141414', muted: '#5c5a55', accent: '#c2410c', line: '#e6e2da' }, fonts: { display: '"Source Han Serif SC", "Songti SC", Georgia, serif', body: '"Source Han Sans SC", "PingFang SC", system-ui, sans-serif' } },
  /** 瑞士：网格克制，单一强调蓝，版心 1240。 */
  { id: 'swiss', label: '瑞士 · 网格克制', measure: 1240, tokens: { bg: '#ffffff', fg: '#0b0b0c', muted: '#6b6b70', accent: '#1d4ed8', line: '#e8e8ea' }, fonts: { display: '"Helvetica Neue", "Inter", system-ui, sans-serif', body: '"Helvetica Neue", "Inter", system-ui, sans-serif' } },
  /** 柔光：暖白底 + 墨绿强调，版心 1120。 */
  { id: 'soft', label: '暖白 · 产品叙事', measure: 1120, tokens: { bg: '#fdfcf9', fg: '#1b1a17', muted: '#6f6a61', accent: '#0f766e', line: '#ece7dd' }, fonts: { display: '"PingFang SC", "Inter", system-ui, sans-serif', body: '"PingFang SC", "Inter", system-ui, sans-serif' } },
]

/** 画幅：单页固定 1440 宽，长图按内容高度裁。 */


export interface PageBrief {
  title: string
  kicker?: string
  lede?: string
  sections: string[]
  /**
   * 每节正文，按 `sections` 下标对应；缺省或该位为空时写占位句。
   * 只影响正文，不改变分节数量——样例页与生成链共用同一套结构。
   */
  bodies?: readonly string[]
  styleId: string
  /** 行动号召，可省。 */
  cta?: string
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** 按 id 取风格；未知 id 落 `editorial`，不让拼错的 id 变成空白页。 */
export function resolvePageStyle(id: string): PageStyle {
  return PAGE_STYLES.find(style => style.id === id) ?? (PAGE_STYLES[0] as PageStyle)
}

/**
 * 生成单页 HTML。
 *
 * @param brief - 标题、眉题、导语、分节标题与风格 id。
 * @returns 自包含 HTML（无外链、无脚本）。
 */
export function buildPageHtml(brief: PageBrief): string {
  const style = resolvePageStyle(brief.styleId)
  const t = style.tokens
  const sections = brief.sections.filter(item => item.trim() !== '').slice(0, 12)
  const sectionHtml = sections
    .map((title, index) => {
      const body = brief.bodies?.[index]?.trim()
      const text = body === undefined || body === '' ? `此节待补正文：${title}。` : body
      return `<section class="sec"><span class="no">${String(index + 1).padStart(2, '0')}</span><h2>${escapeHtml(title)}</h2><p class="body">${escapeHtml(text)}</p></section>`
    })
    .join('')
  const cta = brief.cta === undefined || brief.cta === '' ? '' : `<a class="cta" href="#start">${escapeHtml(brief.cta)}</a>`
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=${style.measure}"><title>${escapeHtml(brief.title)}</title><style>
:root{--bg:${t.bg};--fg:${t.fg};--muted:${t.muted};--accent:${t.accent};--line:${t.line}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font-family:${style.fonts.body};-webkit-font-smoothing:antialiased}
.page{width:${style.measure}px;margin:0 auto;padding:96px 72px 120px}
.kicker{font-size:13px;letter-spacing:.22em;text-transform:uppercase;color:var(--muted);margin:0 0 28px}
h1{font-family:${style.fonts.display};font-size:64px;line-height:1.08;letter-spacing:-.02em;margin:0 0 20px;max-width:18ch}
.lede{font-size:19px;line-height:1.7;color:var(--muted);max-width:52ch;margin:0 0 56px}
.rule{height:1px;background:var(--line);margin:0 0 56px}
.sec{display:grid;grid-template-columns:56px 1fr;column-gap:24px;padding:28px 0;border-top:1px solid var(--line)}
.sec:last-of-type{border-bottom:1px solid var(--line)}
.no{font-size:12px;letter-spacing:.12em;color:var(--accent);padding-top:8px}
h2{font-size:26px;line-height:1.3;margin:0 0 10px;font-weight:600}
.body{font-size:16px;line-height:1.75;color:var(--muted);max-width:68ch;margin:0}
.cta{display:inline-block;margin-top:44px;padding:12px 22px;border:1px solid var(--fg);color:var(--fg);text-decoration:none;font-size:15px;letter-spacing:.02em}
@media print{body{background:#fff}.cta{border-color:#000}}
</style></head><body data-style="${style.id}"><main class="page"><p class="kicker">${escapeHtml(brief.kicker ?? 'DESIGN WORKBENCH')}</p><h1>${escapeHtml(brief.title)}</h1><p class="lede">${escapeHtml(brief.lede ?? '一句话说清这一页要解决什么问题；把结论放前面。')}</p><div class="rule"></div>${sectionHtml}${cta}</main></body></html>`
}

/** 检查项：与 `services/stations.ts` 的网页检查同口径，供 adapter 独立使用。 */
export interface PageIssue { level: 'error' | 'warn'; code: 'NO_TITLE' | 'NO_H1' | 'ALT_MISSING' | 'EMPTY'; message: string }

/**
 * 静态自检（纯函数）。
 *
 * @param html - 待检查的单页 HTML。
 */
export function auditPage(html: string): PageIssue[] {
  const issues: PageIssue[] = []
  if (html.trim() === '') return [{ level: 'error', code: 'EMPTY', message: '页面还是空的' }]
  if (!/<title>[^<]+<\/title>/i.test(html)) issues.push({ level: 'warn', code: 'NO_TITLE', message: '缺少 title' })
  if (!/<h1[^>]*>/i.test(html)) issues.push({ level: 'error', code: 'NO_H1', message: '缺少一级标题' })
  for (const match of html.matchAll(/<img(?![^>]*\balt=)[^>]*>/gi)) {
    issues.push({ level: 'warn', code: 'ALT_MISSING', message: `有图片缺少 alt（${match.index ?? 0}）` })
  }
  return issues
}
