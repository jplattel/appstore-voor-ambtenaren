import assert from 'node:assert/strict'
import { cover, paint } from '../apps/zwart-lakken/paint.ts'
import { readSource } from '../apps/zwart-lakken/read.ts'

assert.deepEqual(cover([{ start: 3, end: 6 }, { start: 0, end: 2 }, { start: 5, end: 8 }]), [
  { start: 0, end: 2 },
  { start: 3, end: 8 },
])
assert.equal(cover([]).length, 0)

const painted = paint('Jan Jansen belt', [{ start: 0, end: 3 }, { start: 4, end: 10 }])
assert.equal(painted.count, 2)
assert.equal(painted.text, '███ ██████ belt')
assert.deepEqual(paint('abc', [{ start: 5, end: 9 }]), { text: 'abc', count: 0 })

const text = await readSource(new File(['Hoi'], 'notitie.txt', { type: 'text/plain' }))
assert.equal(text.kind, 'text')
assert.equal(text.text, 'Hoi')
const markdown = await readSource(new File(['# Kop'], 'notitie.md', { type: 'text/markdown' }))
assert.equal(markdown.text, '# Kop')
for (const [name, type] of [
  ['brief.pdf', 'application/pdf'],
  ['brief.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  ['brief.doc', 'application/msword'],
]) {
  await assert.rejects(readSource(new File(['x'], name, { type })), /alleen met tekst/, name)
}
await assert.rejects(readSource(new File(['   '], 'leeg.txt', { type: 'text/plain' })), /geen tekst/)

console.log('Zwart lakken text regressions passed')
