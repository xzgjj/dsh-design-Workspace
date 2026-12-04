/**
 * 网页工位的「改 → 生成 → 预览 → 采用 → 撤销」闭环（P26 从 `view.ts` 拆出）。
 *
 * 只依赖工位客户端与状态钩子，不渲染布局；生成成功后通过 `openPage`
 * 把新页面交给右侧停靠列（P26 R7）。
 */

import type { Setter } from '../types.js'
import { runBusy } from '../task.js'
import { WEB_SAMPLES, findWebSample } from '../../shared/web-samples.js'
import { pageNameOf, pageUrlOf, type BrowserRequest } from '../browser/model.js'
import type { StationDeps, StationState } from './view.js'

/** 生成面板的四个输入；由 hook 的 state 提供，动作函数只读。 */
interface GenForm {
 title: string
 goal: string
 audience: string
 styleId: string
}

/** 生成闭环运行所需的依赖与出口；集中成对象，动作函数就不必抓七八个闭包。 */
interface GenRuntime {
 deps: StationDeps
 projectId: string
 state: StationState
 form: () => GenForm
 setBusy: Setter<boolean>
 setHtml: Setter<string | null>
 setDegraded: Setter<string[]>
 /** 打开右侧停靠列（P26）；宿主页签作为备通道另走 openPreview。 */
 openPage: (request: BrowserRequest) => void
}

/** 撤销后的提示文案；由动作函数与测试共用。 */
export function rollbackNotice(revision: number): string {
 return `已撤销 · 回到 R${revision}`
}

async function pagePreviewNow(rt: GenRuntime): Promise<void> {
 if (rt.projectId === '') return
 const result = await rt.deps.client.pagePreview(rt.projectId)
 rt.setHtml(result.html)
 rt.setDegraded(result.degraded)
 if (result.html === null) rt.state.setNotice(result.reason ?? '还没有渲染结果，请先生成')
}

/** 在工位停靠列打开工程页；标题取生成表单，空标题回落“网页预览”。 */
function pageOpenNow(rt: GenRuntime, page: string): void {
 if (rt.projectId === '') return
 const form = rt.form()
 rt.openPage({
  projectId: rt.projectId,
  page,
  title: form.title === '' ? '网页预览' : form.title,
  url: pageUrlOf(rt.projectId, page),
 })
}

function optionalField(key: 'title' | 'goal' | 'audience', value: string): Record<string, string> {
 return value === '' ? {} : { [key]: value }
}

async function pageGenerateNow(rt: GenRuntime): Promise<void> {
 const form = rt.form()
 if (rt.projectId === '') {
  rt.state.setNotice('先新建一个网页工位工程')
  return
 }
 const web = rt.state.payload.kind === 'page' ? rt.state.payload.web : null
 await runBusy(rt.setBusy, rt.state.fail, async () => {
  const result = await rt.deps.client.generate(rt.projectId, {
   ...optionalField('title', form.title),
   ...optionalField('goal', form.goal),
   ...optionalField('audience', form.audience),
   sections: web?.outline[0]?.sections ?? [],
   styleId: form.styleId,
  })
  rt.setDegraded(result.degraded)
  const page = pageNameOf(result.primary)
  const done = `已生成 ${page} · R${result.revision}`
  const degraded = `已生成 HTML，降级：${result.degraded.join('、')}`
  rt.state.setNotice(result.degraded.length === 0 ? done : degraded)
  await rt.state.reload()
  await pagePreviewNow(rt)
  // 设计好后右侧自动出现浏览器列并加载新版本（P26 R7）。
  pageOpenNow(rt, page)
 })
}

async function pageUndoNow(rt: GenRuntime): Promise<void> {
 const project = rt.state.project
 if (project === null) return
 await runBusy(rt.setBusy, rt.state.fail, async () => {
  const result = await rt.deps.client.undo(rt.projectId, project.meta.revision)
  await rt.state.reload()
  rt.state.setNotice(rollbackNotice(result.revision))
 })
}

/** 示例页用固定工程位存批注（`des-sample`），不与真实工程混写。 */
const SAMPLE_PROJECT = 'des-sample'

/** 打开预置样例：内联 HTML，走停靠列，不请求页面路由。 */
function openSampleNow(rt: GenRuntime, sampleId: string): boolean {
 const sample = findWebSample(sampleId)
 if (sample === undefined) {
  rt.state.setNotice('示例不存在')
  return false
 }
 rt.openPage({ projectId: SAMPLE_PROJECT, page: `${sample.id}.html`, title: `示例 · ${sample.name}`, url: '', html: sample.html })
 return true
}

/** S1/S4：网页工位的「改 → 生成 → 预览 → 采用 → 撤销」闭环。 */
export function usePageGenerate(deps: StationDeps, projectId: string, state: StationState, save: () => Promise<void>, openPage: (request: BrowserRequest) => void) {
 const React = deps.React
 const [title, setTitle] = React.useState<string>('')
 const [goal, setGoal] = React.useState<string>('')
 const [audience, setAudience] = React.useState<string>('')
 const [styleId, setStyleId] = React.useState<string>('editorial')
 const [busy, setBusy] = React.useState<boolean>(false)
 const [degraded, setDegraded] = React.useState<string[]>([])
 const [html, setHtml] = React.useState<string | null>(null)
 const rt: GenRuntime = {
  deps,
  projectId,
  state,
  form: () => ({ title, goal, audience, styleId }),
  setBusy,
  setHtml,
  setDegraded,
  openPage,
 }

 return {
  title, setTitle, goal, setGoal, audience, setAudience, styleId, setStyleId,
  busy, degraded, html,
  samples: WEB_SAMPLES,
  previewNow: () => pagePreviewNow(rt),
  generate: () => pageGenerateNow(rt),
  adopt: save,
  undoNow: () => pageUndoNow(rt),
  openPreviewNow: () => { pageOpenNow(rt, 'page.html'); return true },
  openSample: (id: string) => openSampleNow(rt, id),
  canOpenPreview: true,
 }
}
