import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const temp = await mkdtemp(path.join(os.tmpdir(), 'redaction-tests-'))
let chrome, socket
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
async function retry(fn, timeout = 30_000) {
  const end = Date.now() + timeout
  let last
  while (Date.now() < end) {
    try {
      const value = await fn()
      if (value) return value
    } catch (error) { last = error }
    await sleep(200)
  }
  throw new Error('Timed out waiting for browser: ' + (last?.message ?? 'no result'))
}
try {
  const input = path.join(root, 'scripts/tests/zwart-lakken-browser.html')
  await build({
    configFile: false, root: path.dirname(input), base: './', publicDir: false,
    plugins: [viteSingleFile()],
    build: { outDir: path.join(temp, 'build'), emptyOutDir: true, assetsInlineLimit: 100_000_000, cssCodeSplit: false, modulePreload: false, rollupOptions: { input } },
  })
  const file = path.join(temp, 'build/zwart-lakken-browser.html')
  const browser = process.env.CHROME_BIN || 'google-chrome'
  const profile = path.join(temp, 'profile')
  chrome = spawn(browser, [
    '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--disable-background-networking',
    '--disable-extensions', '--no-first-run', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, pathToFileURL(file).href,
  ], { stdio: ['ignore', 'ignore', 'pipe'] })
  let launchError, diagnostics = ''
  chrome.on('error', error => { launchError = error })
  chrome.stderr.on('data', data => { diagnostics = (diagnostics + String(data)).slice(-8000) })
  const port = await retry(async () => {
    if (launchError) throw launchError
    return (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]
  })
  const target = await retry(async () => {
    const pages = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()
    return pages.find(page => page.type === 'page' && page.url.startsWith('file:'))
  })
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('DevTools connection timed out')), 10_000)
    socket.addEventListener('open', () => { clearTimeout(timer); resolve() }, { once: true })
    socket.addEventListener('error', event => { clearTimeout(timer); reject(new Error('DevTools connection failed: ' + event.type)) }, { once: true })
  })
  let id = 0
  function evaluate(expression) {
    return new Promise((resolve, reject) => {
      const current = ++id
      const timer = setTimeout(() => {
        socket.removeEventListener('message', receive)
        reject(new Error('DevTools evaluation timed out'))
      }, 5000)
      function receive(event) {
        const message = JSON.parse(event.data)
        if (message.id !== current) return
        clearTimeout(timer)
        socket.removeEventListener('message', receive)
        if (message.error || message.result?.exceptionDetails) reject(new Error(JSON.stringify(message)))
        else resolve(message.result?.result?.value)
      }
      socket.addEventListener('message', receive)
      socket.send(JSON.stringify({ id: current, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }))
    })
  }
  try {
    const status = await retry(async () => {
      const response = await evaluate('({status:document.body?.dataset.status, report:document.getElementById("result")?.textContent})')
      return response?.status ? response : null
    }, 120_000)
    console.log(status.report)
    if (status.status !== 'pass') throw new Error('Browser regressions failed')
  } catch (error) {
    console.error(await evaluate('document.getElementById("result")?.textContent').catch(() => 'No test output'))
    console.error(diagnostics)
    throw error
  }
} finally {
  socket?.close()
  if (chrome && chrome.exitCode === null) {
    const exited = new Promise(resolve => chrome.once('exit', resolve))
    chrome.kill('SIGTERM')
    await Promise.race([exited, sleep(2000)])
    if (chrome.exitCode === null) chrome.kill('SIGKILL')
  }
  await rm(temp, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 })
}
