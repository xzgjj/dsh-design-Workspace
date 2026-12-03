/**
 * 共享胶囊定位单测：无选中项要隐藏、几何要贴合目标、下划线不能跟着长高。
 *
 * 客户端半是浏览器 bundle，这里用 esbuild 现场打成 ESM 再导入函数本体。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))

async function loadMotion() {
  const result = await build({
    entryPoints: ['src/client/motion.ts'],
    absWorkingDir: ROOT,
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
  })
  const code = result.outputFiles[0].text
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
}

function createPill() {
  const props = new Map()
  return {
    props,
    style: {
      setProperty: (name, value) => props.set(name, String(value)),
      removeProperty: name => props.delete(name),
    },
  }
}

test('该组无选中项：胶囊隐藏，不留下 0 宽指示条', async () => {
  const { placePill } = await loadMotion()
  const pill = createPill()
  placePill(pill, null, false)
  assert.equal(pill.props.get('visibility'), 'hidden')
  assert.equal(pill.props.has('transform'), false)
  assert.equal(pill.props.has('width'), false)
})

test('有选中项：位置/宽度/高度逐项贴合目标', async () => {
  const { placePill } = await loadMotion()
  const pill = createPill()
  const target = { offsetLeft: 10, offsetTop: 120, offsetWidth: 183, offsetHeight: 34 }
  placePill(pill, target, true, true)
  assert.equal(pill.props.get('visibility'), 'visible')
  assert.equal(pill.props.get('transform'), 'translate(10px, 120px)')
  assert.equal(pill.props.get('width'), '183px')
  assert.equal(pill.props.get('height'), '34px')
  assert.equal(pill.props.has('transition'), false, '动画路径不能每帧重置过渡')
})

test('目标尚未布局（宽 0）：保持原位，不把胶囊缩没', async () => {
  const { placePill } = await loadMotion()
  const pill = createPill()
  placePill(pill, { offsetLeft: 0, offsetTop: 0, offsetWidth: 0, offsetHeight: 34 }, true, true)
  assert.equal(pill.props.size, 0)
})

test('顶部标签胶囊不传 matchHeight：只同步横向，2px 下划线不被拉高', async () => {
  const { placePill } = await loadMotion()
  const pill = createPill()
  placePill(pill, { offsetLeft: 12, offsetTop: 0, offsetWidth: 48, offsetHeight: 27 }, true)
  assert.equal(pill.props.get('width'), '48px')
  assert.equal(pill.props.has('height'), false)
})

test('首帧关闭动画：先禁用过渡，再在下一帧恢复', async () => {
  const { placePill } = await loadMotion()
  const pill = createPill()
  const frames = []
  globalThis.window = { requestAnimationFrame: callback => frames.push(callback) }
  placePill(pill, { offsetLeft: 0, offsetTop: 36, offsetWidth: 183, offsetHeight: 34 }, false, true)
  assert.equal(pill.props.get('transition'), 'none')
  for (const run of frames) run()
  assert.equal(pill.props.has('transition'), false)
  delete globalThis.window
})
