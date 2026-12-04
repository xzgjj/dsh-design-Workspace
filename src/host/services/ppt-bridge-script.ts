/**
 * 内嵌稿面的桥脚本（以字符串形式提供，不经过构建产物）。
 *
 * 只在引擎 `deck.html` 的 iframe 里运行，做三件事：
 * 1. 收掉引擎自带的放映控件，让工作台里只剩画面；
 * 2. 按 `#slide-N` 定位，并回报"当前第几页"；
 * 3. 双击时把命中文字交给宿主，由宿主映射到工程字段再走 op。
 *
 * 脚本故意不依赖任何构建模块：iframe 是 `blob:` 文档，只认这一个纯文本 src。
 */
export const BRIDGE_JS = `(() => {
  const NS = 'dsd-ppt'
  const script = document.currentScript
  const deckId = (script && script.dataset.deckId) || ''
  const readOnly = script && script.dataset.readonly === 'true'
  const frames = Array.from(document.querySelectorAll('.slide-frame'))
  const slides = Array.from(document.querySelectorAll('.slide'))

  const chrome = document.createElement('style')
  chrome.textContent = '#counter,#progress,#fullscreen,#notes-panel,#notes-toggle,#presenter-toggle,#overview-toggle,#help-panel,#help-toggle,#toast,#brand,#nav,#dots,#stage-hint{display:none!important}.slide-frame{cursor:auto!important}'
  document.head.appendChild(chrome)

  const total = slides.length
  let lastIndex = 0
  let timer = 0

  function activeIndex() {
    const active = document.querySelector('.slide.is-active')
    if (active) return slides.indexOf(active) + 1
    const current = document.querySelector('.slide-frame.is-current')
    return current ? Number(current.dataset.frame || '1') : 1
  }

  function report() {
    const index = activeIndex()
    if (index === lastIndex) return
    lastIndex = index
    parent.postMessage({ ns: NS, type: 'slide', deckId, index, total }, '*')
  }

  function goto(index) {
    const frame = frames[index - 1]
    if (!frame) return false
    frame.click()
    report()
    return true
  }

  function applyTheme(vars) {
    if (!vars || typeof vars !== 'object') return
    const root = document.documentElement
    const allowed = /^(#|rgba?\\()/
    for (const key of Object.keys(vars)) {
      if (!/^--[a-z0-9-]+$/i.test(key)) continue
      const value = String(vars[key])
      if (value.length > 80 || !allowed.test(value)) continue
      root.style.setProperty(key, value)
    }
  }

  function clean(value) {
    return String(value || '').replace(/\\s+/g, ' ').trim().slice(0, 240)
  }

  document.addEventListener('dblclick', event => {
    if (readOnly) return
    const target = event.target && event.target.closest ? event.target.closest('h1,h2,h3,li,p,span,td,th,figcaption,.kicker,.subtitle') : null
    if (!target) return
    const text = clean(target.textContent)
    if (text === '') return
    event.preventDefault()
    event.stopPropagation()
    parent.postMessage({
      ns: NS, type: 'pick', deckId, index: activeIndex(), total,
      tag: target.tagName.toLowerCase(), cls: String(target.className || '').slice(0, 80), text,
    }, '*')
  }, true)

  window.addEventListener('message', event => {
    const data = event.data
    if (!data || data.ns !== NS) return
    if (data.type === 'goto' && data.index) goto(Number(data.index))
    if (data.type === 'theme') applyTheme(data.vars)
    if (data.type === 'ask') report()
  })

  window.addEventListener('hashchange', () => {
    const match = /^#slide-(\\d+)/.exec(location.hash)
    if (match) goto(Number(match[1]))
  })

  window.addEventListener('load', () => {
    const match = /^#slide-(\\d+)/.exec(location.hash)
    if (match) goto(Number(match[1]))
    else report()
    clearTimeout(timer)
    timer = setTimeout(report, 400)
  })

  new MutationObserver(() => report()).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['class'] })
  window.__dsdGoto = goto
})()`
