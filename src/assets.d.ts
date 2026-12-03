/**
 * 静态资源导入的类型声明。
 *
 * esbuild 把 `.css` 拆成独立文件（`lib/canvas.css`），TypeScript 只需要知道
 * 这种导入在类型层面存在。
 */

declare module '*.css' {
  const css: string
  export default css
}
