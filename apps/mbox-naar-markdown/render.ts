import DOMPurify from 'dompurify'
import { marked } from 'marked'

const purifyConfig = {
  FORBID_TAGS: ['img', 'video', 'audio', 'iframe', 'object', 'embed', 'source', 'track', 'form', 'input', 'button', 'textarea', 'select', 'option'],
  FORBID_ATTR: ['style', 'srcset', 'background'],
}

export function markdownToHtml(source: string) {
  // De metadata bovenaan is voor het bestand, niet voor het voorbeeld.
  const body = source.replace(/^---\n[\s\S]*?\n---\n?/, '')
  try {
    const parsed = marked.parse(body, { async: false, gfm: true, breaks: true })
    return DOMPurify.sanitize(typeof parsed === 'string' ? parsed : '', purifyConfig)
  } catch {
    return DOMPurify.sanitize(`<pre>${escapeHtml(source)}</pre>`, purifyConfig)
  }
}

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
