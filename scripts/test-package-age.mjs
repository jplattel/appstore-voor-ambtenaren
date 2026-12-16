import assert from 'node:assert/strict'
import { lockPackages, newPackages, tooYoung } from './check-package-age.mjs'

let checks = 0

function test(name, run) {
  checks += 1
  try {
    run()
  } catch (error) {
    console.error(`FAIL ${name}`)
    throw error
  }
}

test('lockPackages reads names and versions and skips links', () => {
  const lock = {
    packages: {
      '': { name: 'root' },
      'node_modules/a': { version: '1.0.0' },
      'node_modules/@scope/b': { version: '2.0.0' },
      'node_modules/a/node_modules/c': { version: '3.0.0' },
      'node_modules/alias': { name: 'real', version: '4.0.0' },
      'node_modules/local': { link: true, resolved: 'packages/local' },
    },
  }
  const packages = lockPackages(lock)
  assert.deepEqual([...packages.keys()].sort(), ['@scope/b@2.0.0', 'a@1.0.0', 'c@3.0.0', 'real@4.0.0'])
})

test('newPackages finds added and bumped packages', () => {
  const base = {
    packages: {
      'node_modules/a': { version: '1.0.0' },
      'node_modules/b': { version: '2.0.0' },
    },
  }
  const current = {
    packages: {
      'node_modules/a': { version: '1.1.0' },
      'node_modules/b': { version: '2.0.0' },
      'node_modules/c': { version: '3.0.0' },
      'node_modules/@scope/d': { version: '4.0.0' },
    },
  }
  assert.deepEqual(
    newPackages(base, current).map((pkg) => `${pkg.name}@${pkg.version}`),
    ['@scope/d@4.0.0', 'a@1.1.0', 'c@3.0.0'],
  )
})

test('newPackages treats every package as new against an empty lock', () => {
  const current = { packages: { 'node_modules/a': { version: '1.0.0' } } }
  assert.deepEqual(
    newPackages({ packages: {} }, current).map((pkg) => `${pkg.name}@${pkg.version}`),
    ['a@1.0.0'],
  )
})

test('tooYoung allows packages at or above the minimum age', () => {
  const now = Date.parse('2026-12-16T00:00:00Z')
  const packages = [
    { name: 'old', version: '1.0.0' },
    { name: 'edge', version: '1.0.0' },
    { name: 'young', version: '1.0.0' },
  ]
  const times = new Map([
    ['old@1.0.0', '2026-11-01T00:00:00Z'],
    ['edge@1.0.0', '2026-11-16T00:00:00Z'],
    ['young@1.0.0', '2026-12-10T00:00:00Z'],
  ])
  const violations = tooYoung(packages, times, { minAgeDays: 30, now })
  assert.deepEqual(
    violations.map((violation) => violation.name),
    ['young'],
  )
  assert.equal(Math.round(violations[0].ageDays), 6)
})

test('tooYoung fails closed when a publish date is missing or invalid', () => {
  const now = Date.parse('2026-12-16T00:00:00Z')
  const packages = [
    { name: 'missing', version: '1.0.0' },
    { name: 'broken', version: '1.0.0' },
  ]
  const times = new Map([['broken@1.0.0', 'not a date']])
  const violations = tooYoung(packages, times, { minAgeDays: 30, now })
  assert.equal(violations.length, 2)
  assert.match(violations[0].error, /no publish date/)
  assert.match(violations[1].error, /invalid publish date/)
})

console.log(`package age tests: ${checks} passed`)
