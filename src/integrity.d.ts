declare module 'virtual:integrity' {
  const hashes: Record<string, string>
  export default hashes
}

declare module 'virtual:sizes' {
  // Bytes per app slug, from scripts/build.mjs.
  const sizes: Record<string, number>
  export default sizes
}
