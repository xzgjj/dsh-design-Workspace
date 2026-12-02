/**
 * 页面导航图标：一套 24×24 线性图标，只描边 `currentColor`。
 *
 * 图标单独成文件，避免导航配置里塞 SVG 字符串导致 diff 噪声。
 */

import type { ReactApi } from './types.js'

export type IconName = 'home' | 'works' | 'deck' | 'page' | 'card' | 'text'

const PATHS: Record<IconName, string[]> = {
 home: ['M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1Z', 'M9.5 21v-6h5v6'],
 works: ['M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'],
 deck: ['M4 5h16v10H4z', 'M8 19h8M12 15v4'],
 page: ['M6 3h8l4 4v14H6z', 'M14 3v5h4', 'M9 12h6M9 16h6'],
 card: ['M4 7h10v12H4z', 'M8 4h12v12'],
 text: ['M5 6h14', 'M12 6v14', 'M8 20h8'],
}

/**
 * 渲染导航图标。
 *
 * @param React - 宿主注入的 React。
 * @param name - 图标名。
 * @param size - 像素边长，默认 18。
 */
export function renderIcon(React: ReactApi, name: IconName, size = 18): unknown {
 const paths = PATHS[name].map((d, index) =>
  React.createElement('path', { key: index, d, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }),
 )
 return React.createElement('svg', { viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': true }, ...paths)
}
