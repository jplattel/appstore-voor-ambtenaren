/// <reference path="./gfm.d.ts" />
import TurndownService from 'turndown'
import { gfm } from 'turndown-plugin-gfm'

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

// Een los Markdown-bestand moet niets van internet laden. Een afbeelding wordt
// daarom een gewone link of alleen haar alt-tekst, nooit een ![](...)-beeld.
turndown.addRule('mimeImage', {
  filter: (node) => node.nodeName === 'IMG',
  replacement: (_content, node) => {
    const image = node as HTMLImageElement
    const src = image.getAttribute('src') ?? ''
    const alt = (image.getAttribute('alt') ?? '').trim()
    const label = alt || 'afbeelding'
    if (src === '' || /^cid:/i.test(src) || /^data:/i.test(src) || /^blob:/i.test(src)) {
      return alt ? `[${alt}]` : ''
    }
    return `[${label}](${src})`
  },
})

export function htmlToMarkdown(html: string) {
  // DOMParser maakt een document dat geen scripts uitvoert en geen plaatjes
  // ophaalt. Zo blijft ook het omzetten zelf offline.
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const holder = doc.body
  for (const node of [...holder.querySelectorAll('script, style, head, title, meta, link, noscript, iframe, object, embed, video, audio')]) {
    node.remove()
  }
  for (const image of [...holder.querySelectorAll('img')]) {
    const width = Number(image.getAttribute('width') ?? '0')
    const height = Number(image.getAttribute('height') ?? '0')
    if ((width > 0 && width <= 2) || (height > 0 && height <= 2)) image.remove()
  }
  return tidy(turndown.turndown(holder))
}

export function tidy(markdown: string) {
  return markdown
    .replace(/\r\n/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
