import JSZip from 'jszip'
import { withStorePick } from './pick'

function publishedApp(head: string) {
  return head.includes("connect-src 'none'") || head.includes('connect-src https://tailcat.dev wss://*.ipn.dev')
}

function aborted(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
}

async function fetchBytes(url: string, signal: AbortSignal) {
  try {
    return await fetch(url, { signal })
  } catch (error) {
    if (aborted(error)) throw error
    throw new Error(
      'De bestanden konden niet worden opgehaald. Open de gepubliceerde winkel en probeer het opnieuw.',
    )
  }
}

export async function packStore(apps: { slug: string; title: string }[], signal: AbortSignal) {
  const indexResponse = await fetchBytes('./index.html', signal)
  const indexHtml = await indexResponse.text()
  if (!indexResponse.ok || !indexHtml.includes("connect-src 'self'")) {
    throw new Error('Een eigen selectie kan alleen vanaf de gepubliceerde pagina.')
  }

  const zip = new JSZip()
  zip.file('index.html', withStorePick(indexHtml, apps.map((app) => app.slug)))

  for (const app of apps) {
    const htmlResponse = await fetchBytes(`./apps/${app.slug}.html`, signal)
    const htmlBytes = new Uint8Array(await htmlResponse.arrayBuffer())
    const head = new TextDecoder().decode(htmlBytes.subarray(0, 8000))
    if (!htmlResponse.ok || !publishedApp(head)) {
      throw new Error(`${app.title} staat niet als bestand op deze pagina.`)
    }

    const digestResponse = await fetchBytes(`./apps/${app.slug}.html.sha256`, signal)
    const digestBytes = new Uint8Array(await digestResponse.arrayBuffer())
    const digestText = new TextDecoder().decode(digestBytes).replaceAll('\r\n', '\n')
    const digestOk = new RegExp(`^[a-f0-9]{64}  ${app.slug}\\.html\\n$`).test(digestText)
    if (!digestResponse.ok || !digestOk) {
      throw new Error(`De controlecode van ${app.title} ontbreekt.`)
    }

    zip.file(`apps/${app.slug}.html`, htmlBytes)
    zip.file(`apps/${app.slug}.html.sha256`, digestBytes)
  }

  try {
    return await zip.generateAsync({
      type: 'blob',
      compression: 'DEFLATE',
      compressionOptions: { level: 1 },
      streamFiles: true,
    })
  } catch (error) {
    if (aborted(error)) throw error
    throw new Error('De zip kon niet worden gemaakt.')
  }
}
