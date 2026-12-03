import assert from 'node:assert/strict'
import { checkedRanges, textUnits, trackGlyphs } from '../apps/zwart-lakken/pdf-glyphs.ts'

const units = textUnits([{ start: 0, end: 4, text: 'Wiim', dir: 'ltr' }], checkedRanges('Wiim', [{ start: 1, end: 3 }]))
assert.deepEqual(units.map(x => x.selected), [false, true, true, false])
assert.throws(() => checkedRanges('abc', [{ start: -1, end: 2 }]))
assert.throws(() => textUnits([{ start: 0, end: 1, text: 'א', dir: 'rtl' }], []))

globalThis.DOMPoint = class {
  constructor(x, y) { this.x = x; this.y = y }
  matrixTransform() { return this }
}
function canvas() {
  const drawn = []
  return { drawn, ctx: {
    canvas: { width: 100, height: 100 },
    fillText: (...args) => drawn.push(args),
    strokeText() {}, fill() {}, stroke() {}, clip() {},
    getTransform() { return {} },
    measureText(c) { return { actualBoundingBoxLeft: 0, actualBoundingBoxRight: c === 'W' ? 8 : 2, actualBoundingBoxAscent: 5, actualBoundingBoxDescent: 0 } },
  }}
}
const glyph = c => ({ unicode: c, fontChar: c })
{
  const { ctx, drawn } = canvas()
  const tracker = trackGlyphs(ctx, units, 44, 38)
  tracker.observe(0, { fnArray: [44], argsArray: [[['W','i','i','m'].map(glyph)]] })
  for (const [c,x] of [['W',5],['i',20],['i',25],['m',40]]) ctx.fillText(c,x,20)
  assert.equal(tracker.finish().length, 2)
  assert.deepEqual(drawn.map(x => x[0]), ['W','m'])
  tracker.dispose()
}
{
  const { ctx } = canvas()
  const tracker = trackGlyphs(ctx, units, 44, 38)
  tracker.observe(0, { fnArray: [44], argsArray: [[[glyph('x')]]] })
  assert.throws(() => ctx.fillText('x',10,20))
  tracker.dispose()
}
{
  const { ctx } = canvas()
  const tracker = trackGlyphs(ctx, units, 44, 38)
  tracker.observe(0, { fnArray: [44], argsArray: [[[glyph('W')]]] })
  assert.throws(() => tracker.finish())
  tracker.dispose()
}
console.log('Glyph selection, omission and fail-closed regression checks passed')
