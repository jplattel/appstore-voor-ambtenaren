import JSZip from 'jszip'
import { PDFDocument, PDFName, PDFRawStream, PDFString, StandardFonts, decodePDFRawStream, degrees, rgb, setTextRenderingMode, TextRenderingMode } from 'pdf-lib'
import { getDocument, VerbosityLevel } from 'pdfjs-dist'
import { loadPdf, redactPdf } from '../../apps/zwart-lakken/pdf'
import { loadDocx, redactDocx } from '../../apps/zwart-lakken/docx'
import { readContent, unreferencedObjects } from '../../apps/zwart-lakken/pdf-content'
import { printedPdf } from './printed-pdf'

const flat = (text: string) => text.replace(/\s+/g, '')
function textOf(content: { items: unknown[] }) {
  return content.items.map(item => (typeof item === 'object' && item !== null && 'str' in item ? String(item.str) : '')).join('')
}
function decode(base64: string) {
  const binary = atob(base64.replace(/\s+/g, ''))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

const result = document.getElementById('result')!
const lines: string[] = []
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}
function selection(text: string, value: string) {
  const start = text.indexOf(value)
  assert(start >= 0, 'Fixture text not found: ' + value)
  return [{ start, end: start + value.length }]
}
async function rejects(fn: () => Promise<unknown>, message: string) {
  try { await fn() } catch (error) {
    assert(error instanceof Error && error.name === 'ReadError', message + ': unexpected error: ' + String(error))
    return
  }
  throw new Error(message + ': unexpected export')
}
async function test(name: string, fn: () => Promise<void>) {
  await fn()
  lines.push('PASS ' + name)
  result.textContent = lines.join('\n')
}

const red = rgb(1, 0, 0)
async function raster(bytes: Uint8Array, pageNumber: number) {
  const task = getDocument({ data: bytes.slice(), useWorkerFetch: false, useWasm: false, disableWorkerRendering: true, isOffscreenCanvasSupported: false, verbosity: VerbosityLevel.ERRORS })
  try {
    const pdf = await task.promise
    const page = await pdf.getPage(pageNumber)
    const viewport = page.getViewport({ scale: 2 })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    const context = canvas.getContext('2d')!
    await page.render({ canvas, canvasContext: context, viewport, annotationMode: 0 }).promise
    return { context, content: await page.getTextContent(), pages: pdf.numPages, attachments: await pdf.getAttachments(), annotations: page.getAnnotations() }
  } finally { await task.destroy() }
}
function countPixels(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, predicate: (r: number, g: number, b: number) => boolean) {
  const { data } = ctx.getImageData(x, y, w, h)
  let count = 0
  for (let i = 0; i < data.length; i += 4) if (predicate(data[i], data[i + 1], data[i + 2])) count++
  return count
}
const isRed = (r: number, g: number, b: number) => r > 140 && g < 110 && b < 110
const isBlack = (r: number, g: number, b: number) => r < 15 && g < 15 && b < 15

type ZipWithComment = JSZip & { comment?: string | null }
const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const r = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const rp = 'http://schemas.openxmlformats.org/package/2006/relationships'
const secret = 'Jan.Sensitive@example.test'
const token = 'Confidential42'
function docx(body: string) {
  const zip = new JSZip()
  zip.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
  zip.file('_rels/.rels', '<Relationships xmlns="' + rp + '"><Relationship Id="rId1" Type="' + r + '/officeDocument" Target="word/document.xml"/></Relationships>')
  zip.file('word/document.xml', '<w:document xmlns:w="' + w + '" xmlns:r="' + r + '"><w:body>' + body + '</w:body></w:document>')
  return zip
}
const run = (value: string) => '<w:r><w:t>' + value + '</w:t></w:r>'
const para = (body: string) => '<w:p>' + body + '</w:p>'
async function redactWord(zip: JSZip, value: string) {
  const source = await loadDocx(await zip.generateAsync({ type: 'arraybuffer' }))
  return JSZip.loadAsync(await redactDocx(source, selection(source.text, value)), { checkCRC32: true })
}
async function readXml(zip: JSZip, path: string) {
  const file = zip.file(path)
  assert(file, 'Missing package part ' + path)
  return new DOMParser().parseFromString(await file.async('string'), 'application/xml')
}

async function main() {
  await test('PDF proportional glyphs, partial selection, preserved adjacent text, kept text layer on untouched pages', async () => {
    const pdf = await PDFDocument.create()
    const page = pdf.addPage([360, 180])
    const font = await pdf.embedFont(StandardFonts.Helvetica)
    const size = 24
    const prefix = 'LEFT   '
    const value = 'Wimi'
    const suffix = '   RIGHT'
    page.drawText(prefix + value + suffix, { x: 30, y: 100, size, font, color: red })
    pdf.addPage([360, 180]).drawText('Second page', { x: 30, y: 100, size, font })
    await pdf.attach(new TextEncoder().encode(value), 'private.txt')
    const bytes = await pdf.save()
    const source = await loadPdf(bytes)
    const prepared = await redactPdf(source, selection(source.text, value))
    assert(prepared.previews.length === 1 && prepared.previews[0].page === 1, 'Expected one marked page preview')
    const before = await raster(bytes, 1)
    const after = await raster(prepared.bytes, 1)
    const second = await raster(prepared.bytes, 2)
    assert(after.pages === 2, 'Page count changed')
    assert(!after.attachments || !Object.keys(after.attachments).length, 'Attachment copied')
    // The painted page keeps every other character in an invisible text layer.
    const layer = textOf(after.content)
    assert(!flat(layer).includes(value), 'Redacted text survived in the text layer')
    assert(flat(layer).includes('LEFT') && flat(layer).includes('RIGHT'), 'Text layer lost adjacent text')
    // A page without a bar is copied as-is, so its text layer is untouched.
    assert(textOf(second.content) === 'Second page', 'Untouched page lost its text layer: ' + JSON.stringify(textOf(second.content)))
    const x = Math.floor(2 * (30 + font.widthOfTextAtSize(prefix, size)))
    const end = Math.ceil(2 * (30 + font.widthOfTextAtSize(prefix + value, size)))
    const y = 90, height = 100
    assert(countPixels(before.context, x, y, end - x, height, isRed) > 30, 'Source secret not visible')
    assert(countPixels(after.context, x, y, end - x, height, isRed) === 0, 'Selected red glyph pixels remain')
    assert(countPixels(after.context, x, y, end - x, height, isBlack) > 30, 'No black marks in exported pixels')
    for (const [left, width] of [[0, x - 5], [end + 5, 720 - end - 5]]) {
      const expected = countPixels(before.context, left, y, width, height, isRed)
      const actual = countPixels(after.context, left, y, width, height, isRed)
      assert(expected > 30 && Math.abs(actual - expected) < expected * 0.1, 'Adjacent text changed')
    }
    // The invisible layer must not paint anything outside the marks.
    const markedBlack = countPixels(after.context, x - 8, y - 8, end - x + 16, height + 16, isBlack)
    const totalBlack = countPixels(after.context, 0, 0, 720, 360, isBlack)
    assert(totalBlack === markedBlack, 'Invisible text layer painted pixels')
    assert(countPixels(second.context, 0, 0, 720, 360, isBlack) > 30, 'Unmarked page lost content')
  })
  await test('PDF untouched pages keep their exact text, painted page keeps the rest', async () => {
    const pdf = await PDFDocument.create()
    const font = await pdf.embedFont(StandardFonts.Helvetica)
    const pages = ['Eerste pagina', 'Tweede pagina met ' + token, 'Derde pagina']
    for (const value of pages) pdf.addPage([400, 200]).drawText(value, { x: 30, y: 100, size: 16, font })
    const bytes = await pdf.save()
    const source = await loadPdf(bytes)
    const prepared = await redactPdf(source, selection(source.text, token))
    const exported = await raster(prepared.bytes, 1)
    assert(exported.pages === 3, 'Page count changed')
    const first = await raster(prepared.bytes, 1)
    const middle = await raster(prepared.bytes, 2)
    const last = await raster(prepared.bytes, 3)
    assert(textOf(first.content) === pages[0], 'First page text changed: ' + JSON.stringify(textOf(first.content)))
    assert(textOf(last.content) === pages[2], 'Last page text changed: ' + JSON.stringify(textOf(last.content)))
    assert(!flat(textOf(middle.content)).includes(token), 'Redacted text in the painted page')
    assert(flat(textOf(middle.content)).includes('Tweede'), 'Painted page lost its other text')
  })
  await test('PDF annotation carrying the redacted value blocks a copy of that page', async () => {
    const pdf = await PDFDocument.create()
    const font = await pdf.embedFont(StandardFonts.Helvetica)
    const first = pdf.addPage([400, 200])
    first.drawText('Openbare pagina', { x: 30, y: 100, size: 16, font })
    const annotation = pdf.context.register(pdf.context.obj({
      Type: 'Annot', Subtype: 'Text', Rect: [10, 10, 40, 40], Contents: PDFString.of(token), T: PDFString.of('notitie'), F: 4,
    }))
    first.node.set(PDFName.of('Annots'), pdf.context.obj([annotation]))
    pdf.addPage([400, 200]).drawText(token, { x: 30, y: 100, size: 16, font })
    const bytes = await pdf.save()
    const source = await loadPdf(bytes)
    const prepared = await redactPdf(source, selection(source.text, token))
    const exported = await raster(prepared.bytes, 1)
    const annotations = await exported.annotations
    assert(!JSON.stringify(annotations).includes(token), 'Annotation with the redacted value was copied')
    // The page is painted instead of copied, so only the pixels remain.
    assert(textOf(exported.content) === '', 'Page with a dirty annotation kept its text layer')
    assert(countPixels(exported.context, 0, 0, exported.context.canvas.width, exported.context.canvas.height, isBlack) > 30, 'Page with a dirty annotation lost its content')
  })
  await test('PDF rotated page still exports safely without a text layer', async () => {
    const pdf = await PDFDocument.create()
    const font = await pdf.embedFont(StandardFonts.Helvetica)
    const page = pdf.addPage([400, 200])
    page.setRotation(degrees(90))
    page.drawText('Rond ' + token + ' heen', { x: 30, y: 100, size: 16, font })
    const bytes = await pdf.save()
    const source = await loadPdf(bytes)
    const prepared = await redactPdf(source, selection(source.text, token))
    const exported = await raster(prepared.bytes, 1)
    assert(!flat(textOf(exported.content)).includes(token), 'Redacted text in the export')
    assert(exported.content.items.length === 0, 'Rotated text was placed on an axis-aligned baseline')
    assert(countPixels(exported.context, 0, 0, exported.context.canvas.width, exported.context.canvas.height, isBlack) > 30, 'No black marks')
  })
  await test('PDF from a browser print is redacted in place and keeps its text layer', async () => {
    // Type0 / Identity-H met een ingebedde subset: de pagina wordt herschreven,
    // niet geschilderd. Alleen de gekozen glyphs verdwijnen uit de stream.
    const bytes = decode(printedPdf)
    const source = await loadPdf(bytes)
    const prepared = await redactPdf(source, selection(source.text, 'Jan Jansen'))
    const before = await raster(bytes, 1)
    const one = await raster(prepared.bytes, 1)
    const two = await raster(prepared.bytes, 2)
    assert(prepared.rewritten === 1 && prepared.painted === 0, 'expected the page to be rewritten, not painted: ' + JSON.stringify({ rewritten: prepared.rewritten, painted: prepared.painted }))
    assert(prepared.previews.length === 1 && prepared.previews[0].page === 1, 'expected one preview')
    const exportedPdf = await PDFDocument.load(prepared.bytes.slice())
    assert(unreferencedObjects(exportedPdf).length === 0, 'export contains unreferenced PDF objects')
    const sameBytes = (left: Uint8Array, right: Uint8Array) => left.length === right.length && left.every((value, index) => value === right[index])
    const oldStreams = readContent(await PDFDocument.load(bytes.slice()), 0)
    const decodedStreams = exportedPdf.context
      .enumerateIndirectObjects()
      .flatMap(([, object]) => {
        if (!(object instanceof PDFRawStream)) return []
        try {
          return [decodePDFRawStream(object).decode()]
        } catch {
          return []
        }
      })
    for (const old of oldStreams) {
      assert(!decodedStreams.some((stream) => sameBytes(stream, old)), 'original content stream with the redacted name remains in the export')
    }
    const redacted = textOf(one.content)
    assert(!flat(redacted).includes('JanJansen'), 'Name survived in the text layer')
    assert(flat(redacted).includes('Besluitopaanvraag'), 'Rewritten page lost its other text')
    assert(flat(redacted).includes('2024-000123'), 'Rewritten page lost the adjacent table cell')
    // De tekstlaag is de originele: de eerste glyph staat nog exact waar hij stond.
    const first = one.content.items.find(item => 'str' in item && item.str.trim())
    const original = before.content.items.find(item => 'str' in item && item.str.trim())
    assert(first && original, 'missing text items')
    const round = (values: number[]) => values.map(value => Math.round(value * 100) / 100).join(',')
    assert(round(first.transform) === round(original.transform), 'text layer geometry changed: ' + round(first.transform) + ' vs ' + round(original.transform))
    assert(countPixels(one.context, 0, 0, one.context.canvas.width, one.context.canvas.height, isBlack) > 500, 'No black bars')
    // De pagina zonder balk is ongewijzigd overgenomen.
    assert(textOf(two.content) === source.pageText[1], 'Untouched page text changed: ' + JSON.stringify(textOf(two.content)))
  })
  await test('PDF non-fill rendering mode rejected', async () => {
    const pdf = await PDFDocument.create()
    const page = pdf.addPage([360, 180])
    page.pushOperators(setTextRenderingMode(TextRenderingMode.Outline))
    page.drawText(token, { x: 30, y: 100, size: 20 })
    const source = await loadPdf(await pdf.save())
    await rejects(() => redactPdf(source, selection(source.text, token)), 'Outline text must fail closed')
  })
  await test('DOCX partial run preserves vanish, webHidden and adjacent formatting', async () => {
    const input = docx(para('<w:r><w:rPr><w:vanish/><w:webHidden/><w:highlight w:val="yellow"/><w:color w:val="FF0000"/></w:rPr><w:t>LEFT ' + token + ' RIGHT</w:t></w:r>'))
    const out = await redactWord(input, token)
    const xml = await readXml(out, 'word/document.xml')
    const runs = [...xml.getElementsByTagNameNS(w, 'r')]
    assert(runs.length === 3, 'Expected run split')
    assert(runs.every(x => x.getElementsByTagNameNS(w, 'vanish').length === 1 && x.getElementsByTagNameNS(w, 'webHidden').length === 1), 'Hidden text exposed')
    assert(runs[0].getElementsByTagNameNS(w, 'color')[0].getAttributeNS(w, 'val') === 'FF0000', 'Adjacent formatting changed')
    assert(runs[2].getElementsByTagNameNS(w, 'highlight').length === 1, 'Adjacent highlight removed')
    assert(!xml.documentElement.textContent?.includes(token), 'Secret remains in XML')
    assert(xml.documentElement.textContent === 'LEFT ' + '█'.repeat(token.length) + ' RIGHT', 'Wrong exported text')
  })
  await test('DOCX removes selected hyperlink target, retains unrelated link, sanitizes properties and ZIP comments', async () => {
    const input = docx(para('<w:hyperlink r:id="rId2">' + run(secret) + '</w:hyperlink>' + run(' ') + '<w:hyperlink r:id="rId3">' + run('Public link') + '</w:hyperlink>'))
    input.file('word/_rels/document.xml.rels', '<Relationships xmlns="' + rp + '"><Relationship Id="rId2" Type="' + r + '/hyperlink" Target="mailto:' + secret + '" TargetMode="External"/><Relationship Id="rId3" Type="' + r + '/hyperlink" Target="https://example.test/public" TargetMode="External"/></Relationships>')
    input.file('docProps/core.xml', '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>' + secret + '</dc:creator></cp:coreProperties>', { comment: secret })
    ;(input as ZipWithComment).comment = secret
    const out = await redactWord(input, secret)
    const main = await readXml(out, 'word/document.xml')
    const relations = await readXml(out, 'word/_rels/document.xml.rels')
    const links = [...main.getElementsByTagNameNS(w, 'hyperlink')]
    assert(links.length === 1 && links[0].getAttributeNS(r, 'id') === 'rId3', 'Unrelated hyperlink not preserved')
    assert(relations.getElementsByTagNameNS(rp, 'Relationship').length === 1 && relations.documentElement.firstElementChild?.getAttribute('Id') === 'rId3', 'Selected link relationship survives')
    for (const entry of Object.values(out.files)) {
      if (entry.dir) continue
      assert(!(await entry.async('string')).includes(secret), 'Secret remains in ' + entry.name)
      assert(!entry.comment?.includes(secret), 'Entry comment leaked')
    }
    assert(!(out as ZipWithComment).comment?.includes(secret), 'ZIP comment leaked')
  })
  await test('DOCX shared link target retained only when safe', async () => {
    const input = docx(para('<w:hyperlink r:id="rId2">' + run(secret) + '</w:hyperlink>' + run(' ') + '<w:hyperlink r:id="rId2">' + run('Public link') + '</w:hyperlink>'))
    const rels = (target: string) => '<Relationships xmlns="' + rp + '"><Relationship Id="rId2" Type="' + r + '/hyperlink" Target="' + target + '" TargetMode="External"/></Relationships>'
    input.file('word/_rels/document.xml.rels', rels('https://example.test/public'))
    const out = await redactWord(input, secret)
    const links = (await readXml(out, 'word/_rels/document.xml.rels')).getElementsByTagNameNS(rp, 'Relationship')
    assert(links.length === 1 && links[0].getAttribute('Id') === 'rId2', 'Shared safe relationship removed')
    input.file('word/_rels/document.xml.rels', rels('mailto:' + encodeURIComponent(secret)))
    await rejects(() => redactWord(input, secret), 'Shared secret relationship')
  })
  await test('DOCX selected simple field removed and complex field rejected', async () => {
    const simple = docx(para('<w:fldSimple w:instr=" DOCPROPERTY ' + token + ' ">' + run(token) + '</w:fldSimple>'))
    const out = await redactWord(simple, token)
    assert((await readXml(out, 'word/document.xml')).getElementsByTagNameNS(w, 'fldSimple').length === 0, 'Simple field survives')
    const complex = docx(para('<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> DOCPROPERTY ' + token + ' </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>' + run(token) + '<w:r><w:fldChar w:fldCharType="end"/></w:r>'))
    await rejects(() => redactWord(complex, token), 'Complex field')
  })
  await test('DOCX blocks selected information in custom XML and uninspectable binary data', async () => {
    const input = docx(para(run(token)))
    input.file('customXml/item1.xml', '<data>' + token + '</data>')
    await rejects(() => redactWord(input, token), 'Custom data')
    input.remove('customXml')
    input.file('word/media/image1.png', new Uint8Array([0, 1, 2]))
    await rejects(() => redactWord(input, token), 'Binary data')
  })
}

main().then(() => {
  document.body.dataset.status = 'pass'
  result.textContent = lines.join('\n') + '\nAll browser regressions passed'
}).catch(error => {
  document.body.dataset.status = 'fail'
  result.textContent = lines.join('\n') + '\nFAIL ' + (error instanceof Error ? error.stack : String(error))
})
