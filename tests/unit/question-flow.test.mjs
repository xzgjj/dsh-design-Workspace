/**
 * 提问卡逐题流程（对齐 DSH QuestionComposer）。
 *
 * 回归点：旧版把整批题一次铺满，『确定』要等全部答完才亮，单选点完也不会往前走，
 * 用户只看得到"卡片很长、点了没反应"。这里锁住逐题语义：
 * 一次一题、`1 / N`、单选自动进下一题、跳过本题、末题提交、未答校验回跳。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { createQuestionCard } from '../../lib/conversation-question.js'
import {
  answerOf, answersOf, draftAfterPick, draftAfterTyping, draftAnswered, draftCompleted,
  emptyDraft, firstIncomplete, parseRecommended,
} from '../../lib/conversation-questions.js'

const single = {
  id: 'q1', question: '要哪种版式？', header: '版式', detail: null, multiSelect: false,
  options: [{ label: '杂志感', description: null }, { label: '极简（推荐）', description: '留白多' }], intent: null,
}
const multi = {
  id: 'q2', question: '需要哪些页？', header: null, detail: '可多选', multiSelect: true,
  options: [{ label: '封面', description: null }, { label: '目录', description: null }], intent: null,
}
const openEnded = {
  id: 'q3', question: '还有什么想补充的？', header: null, detail: null, multiSelect: false, options: [], intent: null,
}

/** 假 React：只提供卡片真正用到的三个钩子，按调用序号存状态。 */
function fakeReact() {
  const states = []
  const effects = []
  let cursor = 0
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity) }),
    useState: initial => {
      const index = cursor++
      if (!(index in states)) states[index] = initial
      return [states[index], next => { states[index] = typeof next === 'function' ? next(states[index]) : next }]
    },
    useEffect: effect => { effects[cursor++] = effect },
  }
  let component = null
  let current = null
  const render = () => {
    cursor = 0
    return component(current)
  }
  return {
    React,
    start: (create, props) => {
      component = create
      current = props
      const tree = render()
      // 挂载后跑一次副作用（换批清草稿），之后交互不再重跑，模拟 deps 未变。
      const pending = effects.slice()
      effects.length = 0
      pending.forEach(effect => effect())
      return render()
    },
    rerender: props => {
      if (props !== undefined) current = props
      return render()
    },
  }
}

function text(node) {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (typeof node !== 'object') return ''
  return (node.children ?? []).map(text).join('')
}

function find(node, predicate) {
  if (node === null || typeof node !== 'object') return null
  if (predicate(node)) return node
  for (const child of node.children ?? []) {
    const hit = find(child, predicate)
    if (hit !== null) return hit
  }
  return null
}

const byClass = name => node => typeof node.props?.className === 'string' && node.props.className.split(' ').includes(name)
const byText = label => node => node.type === 'button' && text(node) === label
const heading = tree => text(find(tree, node => node.type === 'h2'))

/** 起一张卡，返回树与提交记录。 */
function mountCard(questions, t = key => key) {
  const fake = fakeReact()
  const submitted = []
  const Card = createQuestionCard({ React: fake.React, t })
  const props = {
    batch: { conversationId: 'c1', rpcId: 'r1', questions },
    onAnswer: (batch, answers, cancelled) => submitted.push({ answers, cancelled }),
  }
  return { fake, submitted, tree: fake.start(Card, props), props }
}

test('纯函数：单选覆盖、多选切换、自由输入顶掉单选', () => {
  const picked = draftAfterPick(single, emptyDraft(), '杂志感')
  assert.deepEqual(picked.selected, ['杂志感'])
  assert.equal(draftAnswered(picked), true)
  const typed = draftAfterTyping(single, picked, '都要')
  assert.deepEqual(typed.selected, [])
  assert.equal(typed.custom, '都要')
  const twice = draftAfterPick(multi, draftAfterPick(multi, emptyDraft(), '封面'), '封面')
  assert.deepEqual(twice.selected, [])
  assert.deepEqual(draftAfterPick(multi, twice, '目录').selected, ['目录'])
})

test('纯函数：跳过算处理完、不算作答；答案里跳过的题发空选中', () => {
  const skipped = { selected: [], custom: '', skipped: true }
  assert.equal(draftAnswered(skipped), false)
  assert.equal(draftCompleted(skipped), true)
  assert.equal(firstIncomplete([draftAfterPick(single, emptyDraft(), '杂志感'), emptyDraft()]), 1)
  assert.equal(firstIncomplete([skipped, draftAfterPick(single, emptyDraft(), '杂志感')]), -1)
  assert.deepEqual(answerOf(single, skipped), { id: 'q1', selected: [] })
  assert.deepEqual(answersOf([single, multi], [draftAfterPick(single, emptyDraft(), '杂志感'), emptyDraft()]), [
    { id: 'q1', selected: ['杂志感'] },
    { id: 'q2', selected: [] },
  ])
})

test('纯函数：推荐徽标剥掉尾注但不改答案值，自由输入去空格', () => {
  assert.deepEqual(parseRecommended('极简（推荐）'), { label: '极简', recommended: true })
  assert.deepEqual(parseRecommended('Keep it (Recommended)'), { label: 'Keep it', recommended: true })
  assert.deepEqual(parseRecommended('杂志感'), { label: '杂志感', recommended: false })
  assert.deepEqual(answerOf(single, { selected: [], custom: '  都要  ', skipped: false }), { id: 'q1', selected: [], custom: '都要' })
})

test('一次只显示一道题，页脚给出 1 / 2 进度', () => {
  const { tree } = mountCard([single, multi])
  assert.equal(heading(tree), '要哪种版式？')
  assert.equal(text(tree).includes('需要哪些页？'), false, '第二题不能同时铺在屏幕上')
  assert.equal(text(find(tree, byClass('dsdc-q-step'))), '1 / 2')
  assert.equal(text(find(tree, byText('chat.question.next'))), 'chat.question.next')
  assert.equal(text(find(tree, byText('chat.question.skipOne'))), 'chat.question.skipOne')
})

/** 收集全部选项按钮，按出现顺序。 */
function optionsOf(tree) {
  const found = []
  const walk = node => {
    if (node === null || typeof node !== 'object') return
    if (byClass('dsdc-q-option')(node)) found.push(node)
    for (const child of node.children ?? []) walk(child)
  }
  walk(tree)
  return found
}

test('单选点完自动进下一题；末题答完即提交整批', () => {
  const { fake, tree, submitted } = mountCard([single, multi])
  optionsOf(tree)[0].props.onClick()
  const second = fake.rerender()
  assert.equal(heading(second), '需要哪些页？')
  assert.equal(text(find(second, byClass('dsdc-q-step'))), '2 / 2')
  assert.equal(text(find(second, byText('chat.question.confirm'))), 'chat.question.confirm')
  optionsOf(second)[1].props.onClick()
  find(fake.rerender(), byText('chat.question.confirm')).props.onClick()
  assert.equal(submitted.length, 1)
  assert.deepEqual(submitted[0].answers, [
    { id: 'q1', selected: ['杂志感'] },
    { id: 'q2', selected: ['目录'] },
  ])
  assert.equal(submitted[0].cancelled, undefined)
})

test('末题没作答点确定：给提示停在本页，不发答案', () => {
  const { fake, tree, submitted } = mountCard([single, multi])
  optionsOf(tree)[0].props.onClick()
  const second = fake.rerender()
  find(second, byText('chat.question.confirm')).props.onClick()
  const third = fake.rerender()
  assert.equal(text(find(third, byClass('dsdc-q-error'))), 'chat.question.unanswered')
  assert.equal(heading(third), '需要哪些页？')
  assert.deepEqual(submitted, [])
})

test('跳过本题保留题位继续走；末题跳过即提交空选中', () => {
  const { fake, tree, submitted } = mountCard([single, multi])
  find(tree, byText('chat.question.skipOne')).props.onClick()
  const second = fake.rerender()
  assert.equal(heading(second), '需要哪些页？')
  find(second, byText('chat.question.skipOne')).props.onClick()
  fake.rerender()
  assert.deepEqual(submitted[0].answers, [
    { id: 'q1', selected: [] },
    { id: 'q2', selected: [] },
  ])
})

test('中间题被清空后提交：回跳到第一道未完成的题', () => {
  const { fake, tree, submitted } = mountCard([single, multi, openEnded])
  optionsOf(tree)[0].props.onClick()
  let next = fake.rerender()
  // 多选先勾上再取消，等于没答；再用页脚 › 走到最后一题。
  optionsOf(next)[0].props.onClick()
  next = fake.rerender()
  optionsOf(next)[0].props.onClick()
  next = fake.rerender()
  find(next, node => byClass('dsdc-q-nav')(node) && node.props['aria-label'] === 'chat.question.next').props.onClick()
  next = fake.rerender()
  assert.equal(heading(next), '还有什么想补充的？')
  find(next, node => node.props?.className === 'dsdc-q-custom dsdc-q-custom--area')
    .props.onChange({ target: { value: '加一页附录' } })
  next = fake.rerender()
  find(next, byText('chat.question.confirm')).props.onClick()
  const jumped = fake.rerender()
  assert.equal(heading(jumped), '需要哪些页？')
  assert.equal(text(find(jumped, byClass('dsdc-q-error'))), 'chat.question.incomplete')
  assert.deepEqual(submitted, [])
})

test('右上角 × 放弃整组，按 cancelled 回传', () => {
  const { tree, submitted } = mountCard([single, multi])
  find(tree, byClass('dsdc-q-close')).props.onClick()
  assert.deepEqual(submitted, [{ answers: [], cancelled: true }])
})

test('自由输入题型：没有选项时用多行框，所以推荐徽标不占位', () => {
  const { tree } = mountCard([openEnded])
  const area = find(tree, node => node.props?.className === 'dsdc-q-custom dsdc-q-custom--area')
  assert.ok(area !== null, '无选项题必须给多行输入框')
  assert.equal(area.props.autoFocus, true)
  assert.equal(optionsOf(tree).length, 0)
})
