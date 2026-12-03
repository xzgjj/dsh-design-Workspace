/** 客户端静态图：构建期内联成 data URI，桌面端离线也能显示。 */
declare module '*.jpg' {
  const source: string
  export default source
}

declare module '*.jpeg' {
  const source: string
  export default source
}

declare module '*.png' {
  const source: string
  export default source
}
