import assert from 'node:assert/strict'
import { PDFDocument, PDFName, StandardFonts, rgb } from 'pdf-lib'
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { readPageText } from '../apps/zwart-lakken/pdf-text.ts'
import { writeContent } from '../apps/zwart-lakken/pdf-content.ts'
import { printedPdf } from './tests/printed-pdf.ts'

const squash = (value) => value.replace(/\s+/gu, '')
const isBlank = (value) => /^\s*$/u.test(value)
const bytesOf = (value) => Uint8Array.from(value, (character) => character.charCodeAt(0))
const close = (actual, expected, tolerance, label) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} !== ${expected} (±${tolerance})`)

async function pdfjsOf(bytes) {
  const task = getDocument({ data: bytes.slice(), verbosity: 0, useWorkerFetch: false, useWasm: false, isOffscreenCanvasSupported: false })
  return { doc: await task.promise, task }
}

/**
 * Onze motor en PDF.js moeten hetzelfde zien: dezelfde tekens in dezelfde
 * volgorde, dezelfde oorsprong per tekst-item, dezelfde transform en dezelfde
 * breedte. Alles in user space, zoals de balken het nodig hebben.
 */
async function check(bytes, label) {
  const pdf = await PDFDocument.load(bytes.slice())
  const { doc, task } = await pdfjsOf(bytes)
  try {
    for (let number = 1; number <= doc.numPages; number++) {
      const page = await doc.getPage(number)
      const content = await page.getTextContent()
      const items = content.items.filter((item) => 'str' in item)
      const ours = readPageText(pdf, number - 1)
      const where = label + ' page ' + number

      assert.equal(squash(ours.text), squash(items.map((item) => item.str).join('')), where + ': character sequence differs')
      assert.deepEqual(ours.blockers, [], where + ': unexpected blockers')

      let cursor = 0
      for (const item of items) {
        // PDF.js zet losse spaties tussen tekstblokken als eigen item; die
        // hebben geen glyph en zeggen niets over onze motor.
        if (!item.str.trim()) continue
        while (cursor < ours.glyphs.length && isBlank(ours.glyphs[cursor].text)) cursor += 1
        const first = ours.glyphs[cursor]
        assert.ok(first, where + ': ran out of glyphs at "' + item.str + '"')
        const [a, b, c, d, e, f] = item.transform
        close(first.x, e, 0.5, where + ' x of "' + item.str + '"')
        close(first.y, f, 0.5, where + ' y of "' + item.str + '"')
        // item.transform = ctm × textMatrix × [size·hScale, 0, 0, size, 0, rise]
        close(a, first.size * first.hScale * first.matrix[0], 0.05, where + ' a of "' + item.str + '"')
        close(b, first.size * first.hScale * first.matrix[1], 0.05, where + ' b of "' + item.str + '"')
        close(c, first.size * first.matrix[2], 0.05, where + ' c of "' + item.str + '"')
        close(d, first.size * first.matrix[3], 0.05, where + ' d of "' + item.str + '"')
        for (const character of item.str) {
          if (isBlank(character)) {
            while (cursor < ours.glyphs.length && isBlank(ours.glyphs[cursor].text)) cursor += 1
            continue
          }
          const glyph = ours.glyphs[cursor]
          assert.ok(glyph, where + ': ran out of glyphs at "' + character + '"')
          assert.equal(glyph.text, character, where + ': glyph text differs')
          cursor += 1
        }
      }
      while (cursor < ours.glyphs.length && isBlank(ours.glyphs[cursor].text)) cursor += 1
      assert.equal(cursor, ours.glyphs.length, where + ': glyphs left over that PDF.js did not report')

      // Per glyph vergelijken we teken en breedte met wat PDF.js zelf tekent.
      // Dat is onafhankelijk van hoe PDF.js tekst in items verdeelt (het zet
      // soms een spatie tussen twee items zonder dat daar een glyph voor is).
      const theirs = []
      const operations = await page.getOperatorList()
      for (let index = 0; index < operations.fnArray.length; index++) {
        if (operations.fnArray[index] !== OPS.showText) continue
        for (const glyph of operations.argsArray[index][0]) if (typeof glyph === 'object') theirs.push(glyph)
      }
      assert.equal(ours.glyphs.length, theirs.length, where + ': glyph count differs from the operator list')
      for (let index = 0; index < theirs.length; index++) {
        const glyph = ours.glyphs[index]
        const scale = glyph.size * glyph.hScale * Math.hypot(glyph.matrix[0], glyph.matrix[1])
        const em = scale === 0 ? 0 : (glyph.width * 1000) / scale
        close(em, theirs[index].width, 0.02, where + ' width of glyph ' + index + ' (' + JSON.stringify(glyph.text) + ')')
        assert.equal(glyph.text, theirs[index].unicode, where + ': glyph text differs at ' + index)
      }
      console.log(`${where}: ${ours.glyphs.length} glyphs match PDF.js on position, size and width`)
    }
  } finally {
    await task.destroy()
  }
}

await check(new Uint8Array(Buffer.from(printedPdf.replace(/\s+/g, ''), 'base64')), 'printed')

{
  // Een stream zoals Word en LaTeX hem schrijven: TJ-arrays met kerning,
  // teken- en woordspatie, horizontale schaal en de ' en " operators.
  const pdf = await PDFDocument.create()
  const page = pdf.addPage([320, 240])
  // De standaard 14 lettertypen hebben geen /Widths; die zetten we er zelf op
  // zodat onze motor en PDF.js dezelfde getallen lezen.
  const metrics = await pdf.embedFont(StandardFonts.Helvetica)
  const widths = []
  for (let code = 32; code <= 255; code++) {
    let width = 500
    try { width = Math.round(metrics.widthOfTextAtSize(String.fromCharCode(code), 1000)) } catch { /* niet in het lettertype */ }
    widths.push(width)
  }
  const font = pdf.context.register(pdf.context.obj({
    Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica', Encoding: 'WinAnsiEncoding',
    FirstChar: 32, LastChar: 255, Widths: widths,
  }))
  const key = page.node.newFontDictionary('Helvetica', font)
  const content = [
    'BT',
    `/${key.toString().replace(/^\//, '')} 12 Tf`,
    '1 0 0 1 20 200 Tm',
    '(AB) Tj',
    '4 Tc [(C) 120 (D)] TJ',
    '2 Tw (E F) Tj',
    '0 Tc 0 Tw',
    '80 Tz (G) Tj',
    '100 Tz 14 TL',
    '(H) Tj 0 -20 Td (I) \'',
    '3 1 (J) "',
    'ET',
  ].join('\n')
  writeContent(pdf, 0, [bytesOf(content)])
  const bytes = await pdf.save()
  await check(bytes, 'TJ')
}

{
  // Zonder /ToUnicode moet WinAnsi nog steeds kloppen: pdf-lib schrijft zo.
  const pdf = await PDFDocument.create()
  const page = pdf.addPage([200, 100])
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  page.drawText('abc', { x: 20, y: 50, size: 12, font, color: rgb(0, 0, 0) })
  const text = readPageText(await PDFDocument.load(await pdf.save()), 0)
  assert.equal(text.text, 'abc', 'WinAnsi without /ToUnicode should still decode')
  assert.deepEqual(text.blockers, ['font-without-widths'], 'a font without /Widths must be reported, not guessed')
}

console.log('Text engine regressions passed')
