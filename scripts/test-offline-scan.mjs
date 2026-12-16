import assert from 'node:assert/strict'
import { CONTENT_POLICY, STORE_CONTENT_POLICY } from './policy.mjs'
import { policyProblems, scanBuiltHtml, scanSource } from './offline-scan.mjs'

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

const cleanHtml = `<!doctype html>
<html lang="nl">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="${CONTENT_POLICY}" />
    <title>Voorbeeld</title>
    <style>
      body { background: url(data:image/png;base64,AAAA); }
    </style>
  </head>
  <body>
    <img src="data:image/png;base64,AAAA" alt="" />
    <a href="https://example.nl/">Een link in de tekst</a>
    <script>const x = \`<img src="https://example.invalid/in-a-string.png">\`</script>
  </body>
</html>`

test('the policies carry no network access', () => {
  assert.equal(
    CONTENT_POLICY,
    "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'",
  )
  assert.equal(
    STORE_CONTENT_POLICY,
    "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'self'; worker-src 'none'; base-uri 'none'; form-action 'none'",
  )
})

test('the policy shape rejects any network access', () => {
  assert.deepEqual(policyProblems(CONTENT_POLICY), [])
  assert.deepEqual(policyProblems(STORE_CONTENT_POLICY, { store: true }), [])
  assert.ok(policyProblems(CONTENT_POLICY, { store: true }).length > 0)
  assert.ok(policyProblems(STORE_CONTENT_POLICY).length > 0)
  assert.ok(policyProblems(CONTENT_POLICY.replace("connect-src 'none'", 'connect-src *')).length > 0)
  assert.ok(policyProblems(`${CONTENT_POLICY}; frame-src *`).length > 0)
})

test('a clean page passes', () => {
  assert.deepEqual(scanBuiltHtml(cleanHtml, CONTENT_POLICY), [])
})

test('a missing content policy is caught', () => {
  const html = cleanHtml.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '')
  assert.match(scanBuiltHtml(html, CONTENT_POLICY).join('\n'), /content policy/)
})

test('a looser content policy is caught', () => {
  const html = cleanHtml.replace(CONTENT_POLICY, CONTENT_POLICY.replace("connect-src 'none'", 'connect-src *'))
  assert.match(scanBuiltHtml(html, CONTENT_POLICY).join('\n'), /content policy/)
})

test('an external script is caught', () => {
  const html = cleanHtml.replace('</body>', '<script src="https://example.invalid/a.js"></script></body>')
  assert.match(scanBuiltHtml(html, CONTENT_POLICY).join('\n'), /external script/)
})

test('a prefetch or preconnect link is caught', () => {
  for (const rel of ['preload', 'prefetch', 'preconnect', 'dns-prefetch', 'stylesheet', 'icon', 'manifest']) {
    const html = cleanHtml.replace(
      '</head>',
      `<link rel="${rel}" href="https://example.invalid/x" /></head>`,
    )
    assert.match(scanBuiltHtml(html, CONTENT_POLICY).join('\n'), /external resource/, rel)
  }
})

test('an external image, iframe, media or object is caught', () => {
  const fragments = [
    '<img src="https://example.invalid/x.png" />',
    '<img srcset="https://example.invalid/x.png 1x" />',
    '<iframe src="https://example.invalid/page"></iframe>',
    '<video src="https://example.invalid/x.mp4" poster="https://example.invalid/x.jpg"></video>',
    '<audio><source src="https://example.invalid/x.mp3" /></audio>',
    '<object data="https://example.invalid/x.pdf"></object>',
    '<embed src="https://example.invalid/x.pdf" />',
    '<link rel="preconnect" href="https://example.invalid" />',
    '<img src="./sibling.png" />',
  ]
  for (const fragment of fragments) {
    const html = cleanHtml.replace('</body>', `${fragment}</body>`)
    assert.match(scanBuiltHtml(html, CONTENT_POLICY).join('\n'), /external resource/, fragment)
  }
})

test('a form action, base href, meta refresh or ping is caught', () => {
  const cases = [
    ['<form action="https://example.invalid/post"></form>', /form/],
    ['<base href="https://example.invalid/" />', /base/],
    ['<meta http-equiv="refresh" content="0; url=https://example.invalid/" />', /refresh/],
    ['<a href="#" ping="https://example.invalid/ping">x</a>', /ping/],
  ]
  for (const [fragment, pattern] of cases) {
    const html = cleanHtml.replace('</body>', `${fragment}</body>`)
    assert.match(scanBuiltHtml(html, CONTENT_POLICY).join('\n'), pattern, fragment)
  }
})

test('an external stylesheet import or url is caught', () => {
  for (const css of ['@import url("https://example.invalid/a.css");', 'body { background: url(https://example.invalid/x.png); }']) {
    const html = cleanHtml.replace('</head>', `<style>${css}</style></head>`)
    assert.match(scanBuiltHtml(html, CONTENT_POLICY).join('\n'), /stylesheet/, css)
  }
  const inline = cleanHtml.replace('<body>', '<body><div style="background:url(https://example.invalid/x.png)"></div>')
  assert.match(scanBuiltHtml(inline, CONTENT_POLICY).join('\n'), /stylesheet/, 'inline style attribute')
})

test('network APIs in source are caught', () => {
  const samples = [
    "fetch('https://example.invalid')",
    'new XMLHttpRequest()',
    "new WebSocket('wss://example.invalid')",
    "new EventSource('https://example.invalid/events')",
    'navigator.sendBeacon(url, data)',
    'importScripts("https://example.invalid/x.js")',
    'navigator.serviceWorker.register("/sw.js")',
    'new RTCPeerConnection()',
    'new WebTransport(url)',
  ]
  for (const sample of samples) {
    assert.ok(scanSource(sample).length > 0, sample)
  }
  assert.deepEqual(scanSource('const text = "geen netwerk hier"; export const a = 1'), [])
})

console.log(`offline scan tests: ${checks} passed`)
