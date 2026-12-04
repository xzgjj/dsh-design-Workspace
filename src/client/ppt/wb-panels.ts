/**
 * 其余四个页签的渲染层：风格与母版、视觉检查、演练、数据与推演。
 *
 * 与内容页拆开的原因：这四页各自有独立的状态形状，混在一个文件里
 * 既会超行数上限，也会让"改检查规则"和"改颜色令牌"互相踩。
 * 这里只渲染，所有写操作都是入参回调。
 */

import type { ReactApi } from '../types.js'
import type { ReviewIssue, ReviewResult } from '../../shared/ppt-review.js'
import { artifactLine, formatLabel, missingFormats } from '../../shared/ppt-export.js'
import type { SimScenario } from '../../shared/ppt-data.js'
import type { Aspect } from '../../shared/contract.js'
import type { StyleOption, StyleCatalogView } from './client.js'
import type { ThemeDraft, WorkspaceTheme } from './theme-client.js'

export interface WbStyleContext {
  React: ReactApi
  catalog: StyleCatalogView | null
  themes: StyleOption[]
  themeId: string
  masterId: string
  aspect: Aspect
  customThemes: WorkspaceTheme[]
  customId: string
  draft: ThemeDraft
  busy: boolean
  onTheme: (id: string) => void
  onMaster: (id: string) => void
  onAspect: (aspect: Aspect) => void
  onPickCustom: (id: string) => void
  onDraft: (key: keyof ThemeDraft, value: string) => void
  onCreate: () => void
  onSave: () => void
  onDelete: () => void
  onApplyCustom: () => void
}

function themeGrid(context: WbStyleContext): unknown {
  const el = context.React.createElement
  const note = context.catalog === null ? '样式目录读取中…' : context.catalog.available ? `引擎提供 ${context.themes.length} 套主题` : context.catalog.reason ?? '引擎未暴露主题清单'
  return el('section', { className: 'dsd-wb-block' },
    el('h3', null, '主题'),
    el('p', { className: 'dsd-wb-hint' }, note),
    el('div', { className: 'dsd-wb-chips' },
      ...context.themes.map(theme => el('button', {
        key: theme.id, type: 'button', className: 'dsd-mini-chip', title: theme.note ?? theme.name,
        'data-active': String(context.themeId === theme.id || context.themeId === theme.id), disabled: context.busy,
        onClick: () => context.onTheme(theme.id),
      }, theme.name)),
    ),
  )
}

function masterBlock(context: WbStyleContext): unknown {
  const el = context.React.createElement
  return el('section', { className: 'dsd-wb-block' },
    el('h3', null, '母版与画幅'),
    el('label', { className: 'dsd-wb-field' }, el('span', null, '母版 id'),
      el('input', {
        value: context.masterId, 'aria-label': '母版 id',
        onChange: (event: Record<string, unknown>) => context.onMaster(String((event.target as { value?: string } | undefined)?.value ?? '')),
      }),
    ),
    el('div', { className: 'dsd-wb-chips' },
      ...(['16:9', '4:5', '1:1'] as Aspect[]).map(aspect => el('button', {
        key: aspect, type: 'button', className: 'dsd-mini-chip', 'data-active': String(context.aspect === aspect),
        onClick: () => context.onAspect(aspect),
      }, aspect)),
    ),
    el('p', { className: 'dsd-wb-hint' }, '字体与配色随主题走；母版只换版式与留白，不逐块改色。'),
  )
}

function customBlock(context: WbStyleContext): unknown {
  const el = context.React.createElement
  const input = (label: string, key: keyof ThemeDraft, type = 'text'): unknown =>
    el('label', { className: 'dsd-wb-field' }, el('span', null, label),
      el('input', {
        type, value: context.draft[key], 'aria-label': label,
        onChange: (event: Record<string, unknown>) => context.onDraft(key, String((event.target as { value?: string } | undefined)?.value ?? '')),
      }))
  return el('section', { className: 'dsd-wb-block' },
    el('h3', null, '工作区自定义风格'),
    el('p', { className: 'dsd-wb-hint' }, '只覆盖颜色与字体，不改版式；导出仍按引擎主题出图。'),
    el('div', { className: 'dsd-wb-custom-list' },
      ...context.customThemes.map(theme => el('button', {
        key: theme.id, type: 'button', className: 'dsd-mini-chip',
        'data-active': String(context.customId === theme.id), onClick: () => context.onPickCustom(theme.id),
      }, el('span', { className: 'dsd-wb-swatch', style: { background: theme.accent } }), theme.name)),
    ),
    el('div', { className: 'dsd-wb-grid2' },
      input('名称', 'name'), input('强调色', 'accent', 'color'),
      input('底色', 'bg', 'color'), input('文字色', 'fg', 'color'),
      input('标题字体', 'headingFont'), input('正文字体', 'bodyFont'),
    ),
    el('div', { className: 'dsd-wb-field-row' },
      el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', disabled: context.busy, onClick: context.onCreate }, '新建一套'),
      el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', disabled: context.busy, onClick: context.onSave }, '保存修改'),
      el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', disabled: context.busy, onClick: context.onDelete }, '删除'),
      el('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', disabled: context.busy, onClick: context.onApplyCustom }, '应用到画面'),
    ),
  )
}

/**
 * 风格与母版页签。
 *
 * @param context - 主题目录、当前令牌与自定义风格操作。
 */
export function stylePanel(context: WbStyleContext): unknown {
  const el = context.React.createElement
  return el('div', { className: 'dsd-wb-scroll' }, themeGrid(context), masterBlock(context), customBlock(context))
}

export interface WbCheckContext {
  React: ReactApi
  result: ReviewResult
  engineQuality: { ok: boolean; errorCount: number; warningCount: number } | null
  /** 最近一次导出的产物；没导出过为空数组。 */
  artifacts: Array<{ name: string; path: string; bytes: number }>
  /** 最近一次导出的版本号；0 表示还没导出。 */
  exportedRevision: number
  /** 当前稿版本，用于提示"导出的是旧版"。 */
  revision: number
  onJump: (slideId: string) => void
  onRefresh: () => void
  onExport: () => void
}

const LEVEL_LABEL: Record<ReviewIssue['level'], string> = { error: '必须修', warn: '建议', info: '提示' }

/** 导出产物：按 html / pptx / json 三行铺，缺哪件就标哪件。 */
function exportBlock(React: ReactApi, context: WbCheckContext): unknown {
  const el = React.createElement
  const missing = missingFormats(context.artifacts)
  const stale = context.exportedRevision !== 0 && context.exportedRevision !== context.revision
  return el('section', { className: 'dsd-wb-block' },
    el('h3', null, '导出产物'),
    context.artifacts.length === 0
      ? el('p', { className: 'dsd-wb-hint' }, '还没导出。点右上角「导出」生成 HTML / PPTX / JSON 三件。')
      : el('div', { className: 'dsd-wb-artifacts' },
          ...context.artifacts.map((file, index) => {
            const line = artifactLine(file)
            return el('div', { key: `${file.name}-${index}`, className: 'dsd-wb-artifact', title: file.path },
              el('span', { className: 'dsd-wb-artifact-format', 'data-format': line.format }, line.label),
              el('span', { className: 'dsd-wb-artifact-name' }, file.name),
              el('span', { className: 'dsd-wb-artifact-size' }, line.size),
            )
          }),
        ),
    missing.length === 0
      ? null
      : el('p', { className: 'dsd-wb-hint' }, `引擎本次未产出：${missing.map(formatLabel).join(' / ')}`),
    stale
      ? el('p', { className: 'dsd-wb-hint', 'data-stale': 'true' }, `导出的是 R${context.exportedRevision}，当前已到 R${context.revision}，需要重新导出`)
      : null,
    el('div', { className: 'dsd-wb-field-row' },
      el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: context.onExport }, '立即导出三件'),
    ),
  )
}

/**
 * 视觉检查页签：问题按页聚合，点一条就跳到那一页精修。
 *
 * @param context - 检查结果、导出产物与跳页回调。
 */
export function checkPanel(context: WbCheckContext): unknown {
  const el = context.React.createElement
  return el('div', { className: 'dsd-wb-scroll' },
    el('section', { className: 'dsd-wb-block' },
      el('h3', null, '检查结果'),
      el('p', { className: 'dsd-wb-summary', 'data-ok': String(context.result.ok) }, context.result.summary),
      el('div', { className: 'dsd-wb-field-row' },
        el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: context.onRefresh }, '重新检查'),
        context.engineQuality === null ? null : el('span', { className: 'dsd-wb-hint' }, `引擎导出体检：${context.engineQuality.ok ? '通过' : `${context.engineQuality.errorCount} 处错误`}`),
      ),
    ),
    exportBlock(context.React, context),
    context.result.issues.length === 0
      ? el('p', { className: 'dsd-wb-hint' }, '没有发现问题。导出前仍建议走一遍演练。')
      : el('div', { className: 'dsd-wb-issues' },
          ...context.result.issues.map((issue, index) => el('button', {
            key: `${issue.code}-${index}`, type: 'button', className: 'dsd-wb-issue',
            'data-level': issue.level, onClick: () => context.onJump(issue.slideId),
          },
            el('span', { className: 'dsd-wb-issue-where' }, issue.slideNo === 0 ? '整稿' : `第 ${issue.slideNo} 页`),
            el('span', { className: 'dsd-wb-issue-level' }, LEVEL_LABEL[issue.level]),
            el('span', { className: 'dsd-wb-issue-text' }, issue.message),
          )),
        ),
  )
}

export interface WbRehearseContext {
  React: ReactApi
  liveUrl: string
  liveError: string
  index: number
  total: number
  title: string
  notes: string
  running: boolean
  elapsed: number
  onIndex: (index: number) => void
  onNotes: (value: string) => void
  onSaveNotes: () => void
  onToggle: () => void
  onReset: () => void
  onFrameLoad: (event: unknown) => void
}

function clockOf(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/**
 * 演练页签：一页画面 + 备注 + 计时；键盘由外层统一接。
 *
 * @param context - 页码、计时与备注。
 */
export function rehearsePanel(context: WbRehearseContext): unknown {
  const el = context.React.createElement
  return el('div', { className: 'dsd-wb-rehearse' },
    el('div', { className: 'dsd-wb-rehearse-bar' },
      el('button', { type: 'button', className: 'dsd-mini-chip', disabled: context.index <= 0, onClick: () => context.onIndex(context.index - 1) }, '上一页'),
      el('span', { className: 'dsd-wb-rehearse-count' }, `${context.index + 1} / ${context.total}`),
      el('button', { type: 'button', className: 'dsd-mini-chip', disabled: context.index >= context.total - 1, onClick: () => context.onIndex(context.index + 1) }, '下一页'),
      el('span', { className: 'dsd-wb-clock', 'data-run': String(context.running) }, clockOf(context.elapsed)),
      el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: context.onToggle }, context.running ? '暂停' : '开始计时'),
      el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: context.onReset }, '归零'),
    ),
    el('div', { className: 'dsd-wb-rehearse-stage' },
      context.liveUrl === ''
        ? el('p', { className: 'dsd-wb-hint' }, context.liveError === '' ? '正在生成画面…' : context.liveError)
        : el('div', { className: 'dsd-wb-stage', style: { aspectRatio: '16 / 9' } },
            el('iframe', { className: 'dsd-wb-frame', title: '演练画面', src: `${context.liveUrl}#slide-${context.index + 1}`, sandbox: 'allow-scripts', onLoad: context.onFrameLoad }),
          ),
    ),
    el('section', { className: 'dsd-wb-block' },
      el('h3', null, `备注 · ${context.title}`),
      el('textarea', {
        className: 'dsd-wb-notes', rows: 5, value: context.notes, 'aria-label': '演讲备注',
        onChange: (event: Record<string, unknown>) => context.onNotes(String((event.target as { value?: string } | undefined)?.value ?? '')),
      }),
      el('div', { className: 'dsd-wb-field-row' },
        el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: context.onSaveNotes }, '保存备注'),
        el('span', { className: 'dsd-wb-hint' }, '← / → 翻页，空格开始/暂停计时'),
      ),
    ),
  )
}

export interface WbDataContext {
  React: ReactApi
  slides: Array<{ id: string; no: number; label: string }>
  activeId: string
  categories: string[]
  values: number[]
  unitLabel: string
  scenarios: SimScenario[]
  projected: Array<{ name: string; values: number[]; total: number; deltaPct: number }>
  baseTotal: number
  peak: number
  busy: boolean
  onPick: (id: string) => void
  onCell: (index: number, value: string) => void
  onScenario: (index: number, patch: Partial<SimScenario>) => void
  onAddScenario: () => void
  onRemoveScenario: (index: number) => void
  onApply: () => void
}

/**
 * 数据与推演页签：左表编辑、右情景投影。
 *
 * @param context - 当前页图表数据与推演结果。
 */
export function dataPanel(context: WbDataContext): unknown {
  const el = context.React.createElement
  return el('div', { className: 'dsd-wb-scroll' },
    el('section', { className: 'dsd-wb-block' },
      el('h3', null, '图表数据'),
      el('div', { className: 'dsd-wb-chips' },
        ...context.slides.map(item => el('button', {
          key: item.id, type: 'button', className: 'dsd-mini-chip',
          'data-active': String(context.activeId === item.id), onClick: () => context.onPick(item.id),
        }, `第 ${item.no} 页 · ${item.label}`)),
      ),
      context.slides.length === 0
        ? el('p', { className: 'dsd-wb-hint' }, '这份稿还没有图表页；把某页版式改成 chart 后回这里编辑数据。')
        : el('table', { className: 'dsd-wb-table' },
            el('thead', null, el('tr', null, el('th', null, '类别'), el('th', null, `数值（${context.unitLabel}）`))),
            el('tbody', null, ...context.categories.map((category, index) => el('tr', { key: `${category}-${index}` },
              el('td', null, category),
              el('td', null, el('input', {
                type: 'number', value: String(context.values[index] ?? 0), 'aria-label': `${category} 数值`,
                onChange: (event: Record<string, unknown>) => context.onCell(index, String((event.target as { value?: string } | undefined)?.value ?? '')),
              })),
            ))),
          ),
    ),
    el('section', { className: 'dsd-wb-block' },
      el('h3', null, '情景推演'),
      el('div', { className: 'dsd-wb-scenarios' },
        ...context.scenarios.map((scenario, index) => el('div', { className: 'dsd-wb-scenario', key: `${index}-${scenario.name}` },
          el('input', {
            value: scenario.name, 'aria-label': `情景 ${index + 1} 名称`,
            onChange: (event: Record<string, unknown>) => context.onScenario(index, { name: String((event.target as { value?: string } | undefined)?.value ?? '') }),
          }),
          el('input', {
            type: 'number', value: String(scenario.deltaPct), 'aria-label': `情景 ${index + 1} 变化百分比`,
            onChange: (event: Record<string, unknown>) => context.onScenario(index, { deltaPct: Number((event.target as { value?: string } | undefined)?.value ?? 0) }),
          }),
          el('button', { type: 'button', className: 'dsd-mini-chip', onClick: () => context.onRemoveScenario(index) }, '移除'),
        )),
        el('div', { className: 'dsd-wb-field-row' },
          el('button', { type: 'button', className: 'dsd-mini-chip', onClick: context.onAddScenario }, '+ 加一个情景'),
          el('span', { className: 'dsd-wb-hint' }, `基准合计 ${context.baseTotal}`),
        ),
      ),
      el('table', { className: 'dsd-wb-table' },
        el('thead', null, el('tr', null, el('th', null, '情景'), el('th', null, '变化'), ...context.categories.map(category => el('th', { key: category }, category)), el('th', null, '合计'))),
        el('tbody', null, ...context.projected.map(item => el('tr', { key: item.name },
          el('td', null, item.name),
          el('td', null, `${item.deltaPct > 0 ? '+' : ''}${item.deltaPct}%`),
          ...item.values.map((value, index) => el('td', { key: `${item.name}-${index}` }, String(value))),
          el('td', null, String(Math.round(item.total * 100) / 100)),
        ))),
      ),
      el('div', { className: 'dsd-wb-bars', 'aria-hidden': 'true' },
        ...context.projected.map(item => el('div', { className: 'dsd-wb-bar', key: `bar-${item.name}` },
          el('span', { className: 'dsd-wb-bar-fill', style: { width: `${Math.round((item.total / context.peak) * 100)}%` } }),
          el('span', { className: 'dsd-wb-bar-label' }, item.name),
        )),
      ),
      el('div', { className: 'dsd-wb-field-row' },
        el('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', disabled: context.busy || context.slides.length === 0, onClick: context.onApply }, '把基准写回图表'),
        el('span', { className: 'dsd-wb-hint' }, '推演只算投影；写回需要你点一次，避免误改对外口径。'),
      ),
    ),
  )
}
