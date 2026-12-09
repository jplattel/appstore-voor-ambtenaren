import assert from 'node:assert/strict'
import { PDFDocument, PDFName, StandardFonts } from 'pdf-lib'
import { readPageText } from '../apps/zwart-lakken/pdf-text.ts'
import { redactPageText } from '../apps/zwart-lakken/pdf-redact.ts'
import { writeContent } from '../apps/zwart-lakken/pdf-content.ts'
import { printedPdf } from './tests/printed-pdf.ts'

const bytesOf = (value) => Uint8Array.from(value, (character) => character.charCodeAt(0))
const near = (actual, expected, tolerance, label) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} !== ${expected} (±${tolerance})`)

/** A one page document whose text is exactly the given content stream. */
async function documentWith(content, { size = 12, rotate } = {}) {
  const pdf = await PDFDocument.create()
  const page = pdf.addPage([400, 300])
  const metrics = await pdf.embedFont(StandardFonts.Helvetica)
  const widths = []
  for (let code = 32; code <= 255; code++) {
    let width = 500
    try { width = Math.round(metrics.widthOfTextAtSize(String.fromCharCode(code), 1000)) } catch { /* not in the font */ }
    widths.push(width)
  }
  const font = pdf.context.register(pdf.context.obj({
    Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica', Encoding: 'WinAnsiEncoding',
    FirstChar: 32, LastChar: 255, Widths: widths,
  }))
  const key = page.node.newFontDictionary('Helvetica', font)
  const name = key.toString().replace(/^\//, '')
  const tm = rotate ? '0 1 -1 0 60 60 Tm' : '1 0 0 1 40 240 Tm'
  writeContent(pdf, 0, [bytesOf(['BT', `/${name} ${size} Tf`, tm, content, 'ET'].join('\n'))])
  return PDFDocument.load(await pdf.save())
}

const runsOf = (text) => [{ start: 0, end: text.length, text, dir: 'ltr' }]
const pick = (text, value) => {
  const start = text.indexOf(value)
  assert.ok(start >= 0, 'fixture text not found: ' + value)
  return { start, end: start + value.length }
}

function rewrite(pdf, value) {
  const page = readPageText(pdf, 0)
  const range = pick(page.text, value)
  return { page, range, redaction: redactPageText(page, runsOf(page.text), [range]) }
}

async function reloaded(pdf, content) {
  writeContent(pdf, 0, [content])
  return PDFDocument.load(await pdf.save())
}

const sources = new Map()

{
  // Eén Tj-string: de glyphs erna moeten op hun plek blijven.
  const pdf = await documentWith('(ABCD) Tj')
  const { page, redaction } = rewrite(pdf, 'BC')
  assert.equal(redaction.text, 'AD', 'surviving text')
  assert.equal(redaction.removed.length, 2, 'removed glyphs')
  const after = readPageText(await reloaded(pdf, redaction.content), 0)
  assert.equal(after.text, 'AD', 'text after rewriting')
  for (const character of ['A', 'D']) {
    const before = page.glyphs.find((glyph) => glyph.text === character)
    const now = after.glyphs.find((glyph) => glyph.text === character)
    near(now.x, before.x, 0.001, character + ' x')
    near(now.y, before.y, 0.001, character + ' y')
  }
  // De balk dekt de weggehaalde tekens en raakt het blijvende niet.
  assert.ok(redaction.bars.length === 1, 'expected one bar')
  const bar = redaction.bars[0]
  const b = page.glyphs.find((glyph) => glyph.text === 'B')
  const c = page.glyphs.find((glyph) => glyph.text === 'C')
  assert.ok(bar.x <= b.x + 0.001 && bar.x + bar.width >= c.x + c.width - 0.001, 'bar does not cover the removed glyphs')
  // De balk mag iets breder zijn dan de glyphs (inkt steekt soms buiten de
  // advance), maar nooit het hart van een blijvend teken raken.
  for (const glyph of after.glyphs) {
    const middle = glyph.x + glyph.width / 2
    assert.ok(!(middle > bar.x && middle < bar.x + bar.width), 'bar covers surviving glyph ' + JSON.stringify(glyph.text))
  }
  sources.set('one Tj', pdf)
}

{
  // Een TJ-array met kerning: alleen de codes weghalen, getallen laten staan.
  const pdf = await documentWith('[(AB) 120 (CD)] TJ')
  const { page, redaction } = rewrite(pdf, 'BC')
  assert.equal(redaction.text, 'AD', 'surviving text')
  const after = readPageText(await reloaded(pdf, redaction.content), 0)
  assert.equal(after.text, 'AD', 'text after rewriting')
  const before = page.glyphs.find((glyph) => glyph.text === 'D')
  const now = after.glyphs.find((glyph) => glyph.text === 'D')
  near(now.x, before.x, 0.001, 'D x in a TJ array')
  const content = new TextDecoder('latin1').decode(redaction.content)
  assert.ok(content.includes('TJ') && !content.includes('> Tj'), 'TJ operator should stay a TJ array')
}

{
  // De ' operator doet ook T*: na het herschrijven moet D nog steeds op de
  // tweede regel staan.
  const pdf = await documentWith('14 TL (AB) Tj (CD) \'')
  const { page, redaction } = rewrite(pdf, 'C')
  assert.equal(redaction.text, 'ABD', 'surviving text')
  const after = readPageText(await reloaded(pdf, redaction.content), 0)
  assert.equal(after.text, 'ABD', 'text after rewriting')
  const before = page.glyphs.find((glyph) => glyph.text === 'D')
  const now = after.glyphs.find((glyph) => glyph.text === 'D')
  near(now.x, before.x, 0.001, 'D x after the quote operator')
  near(now.y, before.y, 0.001, 'D y after the quote operator')
}

{
  // De " operator zet eerst woord- en tekenafstand; die laten we met rust.
  const pdf = await documentWith('14 TL (AB) Tj 2 1 (CD) "')
  const page = readPageText(pdf, 0)
  assert.throws(() => redactPageText(page, runsOf(page.text), [pick(page.text, 'C')]), /./, 'quote-double must be refused')
}

{
  // Gedraaide tekst krijgt geen as-verschoven balk: die pagina wordt geschilderd.
  const pdf = await documentWith('(ABCD) Tj', { rotate: true })
  const page = readPageText(pdf, 0)
  assert.throws(() => redactPageText(page, runsOf(page.text), [pick(page.text, 'BC')]), /./, 'rotated text must be refused')
}

{
  // Een echte Chromium-print: Type0, ingebedde subset, /W en /ToUnicode.
  const bytes = new Uint8Array(Buffer.from(printedPdf.replace(/\s+/g, ''), 'base64'))
  const pdf = await PDFDocument.load(bytes.slice())
  const page = readPageText(pdf, 0)
  assert.deepEqual(page.blockers, [], 'the printed page should be rewritable')
  const range = pick(page.text, 'Jan Jansen')
  const redaction = redactPageText(page, runsOf(page.text), [range])
  const after = readPageText(await reloaded(pdf, redaction.content), 0)
  assert.equal(after.text.replace(/\s+/gu, ''), page.text.replace(/\s+/gu, '').replace('JanJansen', ''), 'surviving text')
  // Alles wat blijft staat nog precies waar het stond.
  const removed = new Set(redaction.removed)
  const survivors = page.glyphs.filter((glyph) => !removed.has(glyph.index))
  assert.equal(after.glyphs.length, survivors.length, 'glyph count after rewriting')
  let moved = 0
  for (const [index, glyph] of after.glyphs.entries()) {
    const before = survivors[index]
    if (glyph.text !== before.text || Math.abs(glyph.x - before.x) > 0.01 || Math.abs(glyph.y - before.y) > 0.01) moved += 1
  }
  assert.equal(moved, 0, 'surviving glyphs moved or changed')
  assert.ok(redaction.bars.length <= 3, 'expected a few bars, got ' + redaction.bars.length)
  console.log(`printed page: ${redaction.removed.length} glyphs removed, ${redaction.bars.length} bar(s), nothing moved`)
}

console.log('Rewriting regressions passed')
