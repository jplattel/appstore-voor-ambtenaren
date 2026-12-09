import assert from 'node:assert/strict'
import { checkedRanges, textUnits, trackGlyphs } from '../apps/zwart-lakken/pdf-glyphs.ts'

const units = textUnits([{ start: 0, end: 4, text: 'Wiim', dir: 'ltr' }], checkedRanges('Wiim', [{ start: 1, end: 3 }]))
assert.deepEqual(units.map(x => x.selected), [false, true, true, false])
assert.throws(() => checkedRanges('abc', [{ start: -1, end: 2 }]))
assert.throws(() => textUnits([{ start: 0, end: 1, text: 'א', dir: 'rtl' }], []))

globalThis.DOMPoint = class {
  constructor(x, y) { this.x = x; this.y = y }
  // Devicetransform: schaal 2, geen rotatie (zoals een upright pagina op 2x).
  matrixTransform(m) { return { x: this.x * m.a + this.y * m.c + m.e, y: this.x * m.b + this.y * m.d + m.f } }
}
const transform = { a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 }
function canvas() {
  const drawn = []
  return { drawn, ctx: {
    canvas: { width: 100, height: 100 },
    font: '20px sans-serif',
    fillText: (...args) => drawn.push(args),
    strokeText() {}, fill() {}, stroke() {}, clip() {},
    getTransform() { return transform },
    measureText(c) { return { width: c === ' ' ? 5 : 8, actualBoundingBoxLeft: 0, actualBoundingBoxRight: c === 'W' ? 8 : 2, actualBoundingBoxAscent: 5, actualBoundingBoxDescent: 0 } },
  }}
}
const glyph = c => ({ unicode: c, fontChar: c })
{
  const { ctx, drawn } = canvas()
  const tracker = trackGlyphs(ctx, units, 44, 38)
  tracker.observe(0, { fnArray: [44], argsArray: [[['W','i','i','m'].map(glyph)]] })
  for (const [c,x] of [['W',5],['i',20],['i',25],['m',40]]) ctx.fillText(c,x,20)
  const { marks, glyphs } = tracker.finish()
  assert.equal(marks.length, 2)
  assert.deepEqual(drawn.map(x => x[0]), ['W','m'])
  // Alleen de behouden tekens komen in de onzichtbare tekstlaag, met hun
  // eigen baseline en device-afmetingen, zodat de export ze kan plaatsen.
  assert.deepEqual(glyphs.map(g => g.text), ['W','m'])
  assert.deepEqual(glyphs.map(g => [g.x, g.y]), [[10,40],[80,40]])
  assert.deepEqual(glyphs.map(g => g.advance), [16,16])
  assert.deepEqual(glyphs.map(g => g.em), [40,40])
  assert.deepEqual(glyphs.map(g => g.op), [0,0])
  tracker.dispose()
}
{
  const { ctx } = canvas()
  const tracker = trackGlyphs(ctx, units, 44, 38)
  // De tekst van een glyph moet bij de eenheden passen; dat blijkt nu al bij
  // het inlezen van de operator, niet pas bij het tekenen.
  assert.throws(() => tracker.observe(0, { fnArray: [44], argsArray: [[[glyph('x')]]] }), /./, 'Glyph text that does not match the units must fail closed')
  tracker.dispose()
}
{
  const { ctx } = canvas()
  const tracker = trackGlyphs(ctx, units, 44, 38)
  tracker.observe(0, { fnArray: [44], argsArray: [[[glyph('W')]]] })
  assert.throws(() => tracker.finish())
  tracker.dispose()
}
{
  // Een pagina zonder selectie mag geen tekstlaag opleveren: de tracker eist
  // dat elke geselecteerde eenheid ook echt is weggelaten.
  const { ctx } = canvas()
  const none = textUnits([{ start: 0, end: 2, text: 'ab', dir: 'ltr' }], [])
  const tracker = trackGlyphs(ctx, none, 44, 38)
  tracker.observe(0, { fnArray: [44], argsArray: [[[glyph('a')].concat([glyph('b')])]] })
  ctx.fillText('a',0,20)
  ctx.fillText('b',8,20)
  assert.throws(() => tracker.finish())
  tracker.dispose()
}
console.log('Glyph selection, omission and fail-closed regression checks passed')
{
  // PDF.js paints niets voor een glyph die niet in het (subset)lettertype zit.
  // Chromium laat bijvoorbeeld het spatieglyph uit de subset weg. De tracker
  // moet zo'n glyph overslaan in plaats van de telling te laten ontsporen.
  const text = 'AB CD'
  const none = textUnits([{ start: 0, end: text.length, text, dir: 'ltr' }], [{ start: 3, end: 5 }])
  const { ctx, drawn } = canvas()
  const tracker = trackGlyphs(ctx, none, 44, 38)
  tracker.observe(0, { fnArray: [44], argsArray: [[[glyph('A'), glyph('B'), { ...glyph(' '), isInFont: false }, glyph('C'), glyph('D')]]] })
  for (const [c, x] of [['A',0],['B',8],['C',30],['D',38]]) ctx.fillText(c, x, 20)
  const { marks, glyphs } = tracker.finish()
  assert.equal(marks.length, 2)
  assert.deepEqual(drawn.map(x => x[0]), ['A','B'])
  assert.deepEqual(glyphs.map(g => g.text), ['A','B'])
  tracker.dispose()
}
{
  // Een geselecteerde glyph die de renderer overslaat kan geen balk krijgen.
  const text = 'ABCD'
  const units2 = textUnits([{ start: 0, end: 4, text, dir: 'ltr' }], [{ start: 1, end: 3 }])
  const { ctx } = canvas()
  const tracker = trackGlyphs(ctx, units2, 44, 38)
  tracker.observe(0, { fnArray: [44], argsArray: [[[glyph('A'), { ...glyph('B'), isInFont: false }, glyph('C'), glyph('D')]]] })
  assert.throws(() => {
    ctx.fillText('A', 0, 20)
    ctx.fillText('C', 16, 20)
    ctx.fillText('D', 24, 20)
    tracker.finish()
  }, /./, 'Selected glyph without ink must fail closed')
  tracker.dispose()
}
{
  // Een glyph die volgens het lettertype getekend had moeten worden maar nooit
  // langskwam, betekent dat de uitlijning niet klopt: stoppen.
  const { ctx } = canvas()
  const tracker = trackGlyphs(ctx, units, 44, 38)
  tracker.observe(0, { fnArray: [44], argsArray: [[[glyph('W'), glyph('i')]]] })
  ctx.fillText('W', 5, 20)
  assert.throws(() => tracker.finish(), /./, 'Unpainted glyph in the font must fail closed')
  tracker.dispose()
}
console.log('Skipped-glyph regression checks passed')
