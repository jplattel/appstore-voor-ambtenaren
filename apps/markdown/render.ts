/// <reference path="./gfm.d.ts" />
import DOMPurify from 'dompurify'
import { marked } from 'marked'
import TurndownService from 'turndown'
import { gfm } from 'turndown-plugin-gfm'

const purifyConfig = {
  ADD_TAGS: ['input'],
  ADD_ATTR: ['checked', 'disabled', 'type'],
  FORBID_ATTR: ['style', 'srcset'],
}

const hookFlag = '__appstoreMarkdownPurify'
if (!(hookFlag in globalThis)) {
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName !== 'INPUT') return
    if (node.getAttribute('type') !== 'checkbox') {
      node.remove()
      return
    }
    node.setAttribute('disabled', '')
  })
  Object.defineProperty(globalThis, hookFlag, { value: true })
}

const turndown = new TurndownService({
  headingStyle: 'atx',
  hr: '---',
  bulletListMarker: '-',
  codeBlockStyle: 'fenced',
  fence: '```',
  emDelimiter: '*',
  strongDelimiter: '**',
  linkStyle: 'inlined',
})
turndown.use(gfm)
turndown.addRule('taskBoxes', {
  filter: (node) => node.nodeName === 'INPUT' && node.getAttribute('type') === 'checkbox',
  replacement: (_content, node) => `${(node as HTMLInputElement).checked ? '[x]' : '[ ]'} `,
})
turndown.addRule('doubleStrike', {
  filter: (node) => node.nodeName === 'DEL' || node.nodeName === 'S' || node.nodeName === 'STRIKE',
  replacement: (content) => `~~${content}~~`,
})

export function markdownToHtml(source: string) {
  try {
    const parsed = marked.parse(source, { async: false, gfm: true })
    return DOMPurify.sanitize(typeof parsed === 'string' ? parsed : '', purifyConfig)
  } catch {
    return DOMPurify.sanitize(`<pre>${escapeHtml(source)}</pre>`, purifyConfig)
  }
}

export function htmlToMarkdown(html: string) {
  const holder = document.createElement('div')
  holder.innerHTML = DOMPurify.sanitize(html, purifyConfig)
  for (const paragraph of [...holder.querySelectorAll('li > p:only-child')]) {
    paragraph.replaceWith(...paragraph.childNodes)
  }
  return tidyMarkdown(turndown.turndown(holder))
}

export async function hydrateImages(root: ParentNode, resolve: (src: string) => Promise<string | null>) {
  const images = [...root.querySelectorAll('img')]
  await Promise.all(
    images.map(async (image) => {
      const src = image.getAttribute('src')
      if (!src || src.startsWith('blob:') || src.startsWith('data:')) return
      const url = await resolve(src).catch(() => null)
      if (url) {
        image.src = url
        return
      }
      const note = document.createElement('span')
      note.className = 'missing'
      note.textContent = image.getAttribute('alt') || 'Afbeelding niet in de map'
      image.replaceWith(note)
    }),
  )
}

export function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function escapeAttr(value: string) {
  return escapeHtml(value).replace(/"/g, '&quot;')
}

function tidyMarkdown(markdown: string) {
  const parts = markdown.split(/(```[\s\S]*?```)/g)
  const body = parts
    .map((part, index) => {
      if (index % 2 === 1) return part
      return part
        .replace(/\u00a0/g, ' ')
        .replace(/^(\s*)([-*+]|\d+\.) {2,}/gm, '$1$2 ')
        .replace(/\[( |x)\] {2,}/g, '[$1] ')
        .replace(/\n{3,}/g, '\n\n')
    })
    .join('')
    .trim()
  return body === '' ? '' : `${body}\n`
}
