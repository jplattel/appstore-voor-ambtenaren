import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'
import { CHAT_CONTENT_POLICY, CONTENT_POLICY, STORE_CONTENT_POLICY } from '../scripts/policy.mjs'

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }
    return entities[character]
  })
}

function titleFor(root: string, kind: 'app' | 'store' | 'page', slug?: string, title?: string) {
  if (kind === 'page') return title ?? 'Stijlen'
  if (kind === 'store') {
    const site = JSON.parse(readFileSync(path.join(root, 'site.json'), 'utf8')) as { name: string }
    return site.name
  }
  const meta = JSON.parse(readFileSync(path.join(root, 'apps', slug ?? '', 'app.json'), 'utf8')) as {
    title: string
  }
  return meta.title
}

export function offlinePolicy(options: {
  kind: 'app' | 'store' | 'page'
  slug?: string
  title?: string
}): Plugin {
  return {
    name: 'offline-policy',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const title = escapeHtml(titleFor(process.cwd(), options.kind, options.slug, options.title))
        const withTitle = /<title>[\s\S]*?<\/title>/.test(html)
          ? html.replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`)
          : html.replace('<head>', `<head>\n    <title>${title}</title>`)
        const policy =
          options.kind === 'store' ? STORE_CONTENT_POLICY : options.slug === 'chat' ? CHAT_CONTENT_POLICY : CONTENT_POLICY
        const meta = `<meta http-equiv="Content-Security-Policy" content="${policy}">`
        if (/<meta[^>]*charset[^>]*>/i.test(withTitle)) {
          return withTitle.replace(/(<meta[^>]*charset[^>]*>)/i, `$1\n    ${meta}`)
        }
        return withTitle.replace(/<head[^>]*>/, (head) => `${head}\n    ${meta}`)
      },
    },
  }
}
