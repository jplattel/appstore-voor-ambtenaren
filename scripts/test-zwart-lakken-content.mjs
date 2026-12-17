import assert from 'node:assert/strict'
import { PDFArray, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib'
import { readContent, tokenize, operators, writeContent, unreferencedObjects } from '../apps/zwart-lakken/pdf-content.ts'
import { printedPdf } from './tests/printed-pdf.ts'

const bytesOf = (value) => Uint8Array.from(value, (character) => character.charCodeAt(0))
const textOf = (bytes) => Buffer.from(bytes).toString('latin1')
const kinds = (tokens) => tokens.filter((token) => token.kind !== 'space' && token.kind !== 'comment').map((token) => token.kind)
const words = (tokens) => tokens.filter((token) => token.kind === 'keyword').map((token) => token.value)

async function fixture() {
  const binary = Buffer.from(printedPdf.replace(/\s+/g, ''), 'base64')
  return new Uint8Array(binary)
}

// De tokens moeten de invoer precies bedekken: achter elkaar geplakt geven ze
// het origineel terug, zonder gaten of overlap.
function roundTrip(bytes, label) {
  const tokens = tokenize(bytes)
  assert.ok(tokens.length > 0, label + ': no tokens')
  assert.equal(tokens[0].start, 0, label + ': first token does not start at 0')
  assert.equal(tokens[tokens.length - 1].end, bytes.length, label + ': last token does not end at the end')
  for (let index = 1; index < tokens.length; index++) {
    assert.equal(tokens[index].start, tokens[index - 1].end, label + ': gap or overlap at token ' + index)
  }
  const joined = Buffer.concat(tokens.map((token) => Buffer.from(bytes.subarray(token.start, token.end))))
  assert.deepEqual(new Uint8Array(joined), bytes, label + ': round trip changed the bytes')
  return tokens
}

{
  const bytes = await fixture()
  const pdf = await PDFDocument.load(bytes.slice())
  for (let page = 0; page < pdf.getPageCount(); page++) {
    const parts = readContent(pdf, page)
    assert.ok(parts.length > 0, 'page ' + page + ': no content stream')
    for (const [index, part] of parts.entries()) {
      const tokens = roundTrip(part, 'page ' + page + ' stream ' + index)
      const names = words(tokens)
      assert.ok(names.includes('BT') && names.includes('ET'), 'page ' + page + ': no text object')
      assert.ok(names.includes('Tj') && names.includes('Tf') && names.includes('Tm'), 'page ' + page + ': no text operators')
      const shows = operators(tokens).filter((operation) => operation.name === 'Tj')
      assert.ok(shows.length > 20, 'page ' + page + ': expected many Tj operators, got ' + shows.length)
      // Dit lettertype is Type0 met 2-byte codes: de operand is een hex-string.
      const first = shows[0].operands[0]
      assert.equal(first.kind, 'hex', 'Tj operand is not a hex string')
      assert.equal(first.bytes.length, 2, 'CID operand should be two bytes')
    }
  }
  console.log('Content stream round trip and text operators on a printed PDF: ok')
}

{
  // De schrijfweg moet dezelfde bytes terugzetten en het bestand leesbaar houden.
  const bytes = await fixture()
  const pdf = await PDFDocument.load(bytes.slice())
  const before = readContent(pdf, 0)
  writeContent(pdf, 0, before)
  const once = await pdf.save()
  const reloaded = await PDFDocument.load(once.slice())
  const after = readContent(reloaded, 0)
  assert.equal(after.length, before.length, 'stream count changed')
  assert.deepEqual(after.map(textOf), before.map(textOf), 'content changed after writing it back')
  const page = reloaded.getPage(0)
  const contents = page.node.Contents()
  assert.ok(contents instanceof PDFRawStream || contents instanceof PDFArray, 'unexpected /Contents')
  console.log('Writing a content stream back leaves the page intact: ok')
}

{
  const tokens = tokenize(bytesOf('(a\\(b\\)c) (nested (paren) ok) (\\101\\102\\103) (line\\\nbreak) ()'))
  const strings = tokens.filter((token) => token.kind === 'string').map((token) => textOf(token.bytes))
  assert.deepEqual(strings, ['a(b)c', 'nested (paren) ok', 'ABC', 'linebreak', ''])
}

{
  const tokens = tokenize(bytesOf('<0025 0056> <002> <41>'))
  const hex = tokens.filter((token) => token.kind === 'hex').map((token) => [...token.bytes])
  assert.deepEqual(hex, [[0x00, 0x25, 0x00, 0x56], [0x00, 0x20], [0x41]])
}

{
  const tokens = tokenize(bytesOf('/Name#20met#20spatie /Plain 12 -3.5 +.5 .25 1. 2'))
  assert.deepEqual(tokens.filter((token) => token.kind === 'name').map((token) => token.value), ['Name met spatie', 'Plain'])
  assert.deepEqual(tokens.filter((token) => token.kind === 'number').map((token) => token.value), ['12', '-3.5', '+.5', '.25', '1.', '2'])
}

{
  // Reacties lopen tot het regeleinde en horen niet bij de operatoren.
  const source = '% een reactie met Tj erin\nBT /F1 12 Tf ET'
  const tokens = roundTrip(bytesOf(source), 'comment')
  assert.deepEqual(words(tokens), ['BT', 'Tf', 'ET'])
  const comment = tokens.find((token) => token.kind === 'comment')
  assert.equal(textOf(source.slice(comment.start, comment.end)).length, '% een reactie met Tj erin'.length)
}

{
  const ops = operators(tokenize(bytesOf('1 0 0 1 20 700 cm [ (a) 120 (b) ] TJ << /MCID 3 >> BDC /F1 12 Tf true BDC')))
  assert.deepEqual(ops.map((operation) => operation.name), ['cm', 'TJ', 'BDC', 'Tf', 'BDC'])
  assert.equal(ops[0].operands.length, 6)
  assert.equal(ops[1].operands.length, 1)
  assert.equal(ops[1].operands[0].kind, 'arrayOpen')
  assert.deepEqual(ops[1].operands[0].items.filter((token) => token.kind !== 'space').map((token) => token.kind), ['string', 'number', 'string'])
  assert.equal(ops[2].operands.length, 1)
  assert.equal(ops[2].operands[0].kind, 'dictOpen')
  assert.deepEqual(ops[2].operands[0].items.filter((token) => token.kind === 'name').map((token) => token.value), ['MCID'])
  assert.equal(ops[4].operands[0].value, 'true', 'true is an operand, not an operator')
}

{
  // Inline afbeeldingen zijn ondoorzichtig: de bytes mogen op een EI lijken.
  const source = 'q BI /W 3 /H 1 /BPC 8 /CS /G ID \x01EI\x02 EI Q'
  const tokens = roundTrip(bytesOf(source), 'inline image')
  const image = tokens.filter((token) => token.kind === 'inlineImage')
  assert.equal(image.length, 1, 'expected one inline image token')
  assert.equal(textOf(source.slice(image[0].start, image[0].end)).slice(-2), 'EI')
  assert.deepEqual(operators(tokens).map((operation) => operation.name), ['q', 'BI', 'Q'])
}

{
  assert.throws(() => tokenize(bytesOf('(unterminated')), /./, 'unterminated string must fail')
  assert.throws(() => tokenize(bytesOf('<0025')), /./, 'unterminated hex string must fail')
  assert.throws(() => tokenize(bytesOf('12 )')), /./, 'stray ) must fail')
  assert.throws(() => tokenize(bytesOf('1 2 .5 ..3')), /./, 'unreadable number must fail')
  assert.throws(() => operators(tokenize(bytesOf('12 13'))), /./, 'operands without an operator must fail')
}

{
  // Een vervangen contentstream mag niet als niet-gerefereerd object in het
  // bestand achterblijven; anders staat de oorspronkelijke tekst er nog in.
  const bytes = await fixture()
  const source = await PDFDocument.load(bytes.slice())
  const original = readContent(source, 0)
  const out = await PDFDocument.create()
  const [page] = await out.copyPages(source, [0])
  out.addPage(page)
  // Een gewijzigde stream, zodat de oude en de nieuwe bytes te onderscheiden zijn.
  const replaced = original.map((part) => bytesOf(textOf(part) + '\n% changed'))
  writeContent(out, 0, replaced)
  const vulnerable = await PDFDocument.load((await out.save()).slice())
  assert.ok(unreferencedObjects(vulnerable).length > 0, 'the fixture should expose the orphaned content stream')

  const clean = await PDFDocument.create()
  const pages = await clean.copyPages(out, out.getPageIndices())
  for (const copy of pages) clean.addPage(copy)
  const saved = await PDFDocument.load((await clean.save()).slice())
  assert.deepEqual(unreferencedObjects(saved), [], 'orphaned content stream survived the copy')
  const streams = saved.context
    .enumerateIndirectObjects()
    .map(([, object]) => object)
    .filter((object) => object instanceof PDFRawStream)
    .map((stream) => {
      try {
        return decodePDFRawStream(stream).decode()
      } catch {
        return null
      }
    })
    .filter(Boolean)
  for (const part of original) {
    assert.ok(
      !streams.some((stream) => Buffer.from(stream).equals(Buffer.from(part))),
      'the original content stream is still in the file',
    )
  }
}

console.log('Content stream tokenizer regressions passed')
