// The palette is picked from a `data-theme` attribute on <html>, so the first
// frame already has the right colours. This runs in the head, before any app
// code, and uses the same rules as src/theme.ts: a remembered choice wins,
// otherwise the system decides.
const boot = `try {
      var saved = localStorage.getItem('theme')
      var dark = saved === 'dark' || (saved !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    } catch (error) {
      document.documentElement.dataset.theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    }`

const tag = `<script>
    ${boot}
  </script>`

export function themeBoot() {
  return {
    name: 'theme-boot',
    transformIndexHtml: {
      order: 'post' as const,
      handler(html: string) {
        // Right after the charset, so the browser has the encoding before it reads
        // the script, and the theme is set before anything renders.
        if (/<meta[^>]*charset[^>]*>/i.test(html)) {
          return html.replace(/(<meta[^>]*charset[^>]*>)/i, `$1\n    ${tag}`)
        }
        return html.replace(/<head[^>]*>/, (head) => `${head}\n    ${tag}`)
      },
    },
  }
}
