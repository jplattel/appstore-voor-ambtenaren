/* De afbeeldingen die bij een presentatie horen. Een Markdown-bestand verwijst
   met een pad als `images/foto.png` naar een bestand ernaast; dit bestand houdt
   de echte bytes bij, zodat het voorbeeld, de PDF en de PowerPoint hetzelfde
   beeld laten zien.

   Er zijn drie bronnen: een .ocideck-pakket (een zip met daarin de beelden),
   losse bestanden die je kiest of neerzet, en wat er nog van de vorige keer in
   de opslag van de browser staat. Alles wordt PNG of JPEG, want alleen die twee
   kennen de PDF en de PowerPoint. */

import JSZip from 'jszip'

export type DeckImage = {
  /** De genormaliseerde naam waaronder de afbeelding te vinden is. */
  key: string
  /** De bestandsnaam, voor de lijst in de zijbalk. */
  name: string
  mime: 'image/png' | 'image/jpeg'
  /** De bytes van het uiteindelijke bestand: altijd PNG of JPEG. */
  bytes: Uint8Array<ArrayBuffer>
  width: number
  height: number
  /** Een blob-adres voor het voorbeeld op het scherm. */
  url: string
}

export type ImageLibrary = Map<string, DeckImage>

export type LookedUpImage = { image: DeckImage; key: string; url: string; width: number; height: number }

const imagePattern = /\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i
const mimeByExtension: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
}

/** Het pad zoals de Markdown het schrijft, klaar om te vergelijken. */
export function imageKey(path: string) {
  let clean = path.trim()
  try {
    clean = decodeURIComponent(clean)
  } catch {
    // Een los procentteken mag geen fout geven; dan blijft het pad zoals het is.
  }
  return clean
    .replace(/[?#].*$/, '')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '')
    .replace(/\\/g, '/')
    .toLowerCase()
}

export function isImageName(name: string) {
  return imagePattern.test(name)
}

/** Zoekt het beeld bij een pad. Een bestand in een submap is ook te vinden op
    zijn naam alleen, zodat `images/foto.png` werkt naast een losse `foto.png`. */
export function resolveImage(library: ImageLibrary, src: string): DeckImage | null {
  const key = imageKey(src)
  if (!key) return null
  const direct = library.get(key)
  if (direct) return direct
  const name = key.split('/').pop() ?? ''
  return library.get(name) ?? null
}

export function lookup(library: ImageLibrary) {
  return (src: string): LookedUpImage | null => {
    const image = resolveImage(library, src)
    if (!image) return null
    return { image, key: image.key, url: image.url, width: image.width, height: image.height }
  }
}

/** De grootste afbeelding die we nog redelijk vinden voor een dia. */
const maxPixels = 40_000_000
const maxSide = 6000

export async function imagesFromFiles(files: File[]): Promise<{ images: DeckImage[]; skipped: string[] }> {
  const images: DeckImage[] = []
  const skipped: string[] = []
  for (const file of files) {
    const name = file.webkitRelativePath || file.name
    if (!file.type.startsWith('image/') && !isImageName(file.name)) continue
    const image = await prepare(name, file)
    if (image) images.push(image)
    else skipped.push(file.name)
  }
  return { images, skipped }
}

/** De beelden uit een .ocideck-pakket. */
export async function imagesFromPackage(zip: JSZip): Promise<{ images: DeckImage[]; skipped: string[] }> {
  const images: DeckImage[] = []
  const skipped: string[] = []
  for (const entry of Object.values(zip.files)) {
    if (entry.dir || !isImageName(entry.name)) continue
    try {
      const bytes = await entry.async('uint8array')
      const extension = entry.name.split('.').pop()?.toLowerCase() ?? ''
      const blob = new Blob([bytes as unknown as BlobPart], { type: mimeByExtension[extension] ?? 'image/png' })
      const image = await prepare(entry.name, blob)
      if (image) images.push(image)
      else skipped.push(entry.name)
    } catch {
      skipped.push(entry.name)
    }
  }
  return { images, skipped }
}

/* Zet een bestand om naar PNG of JPEG en meet het. Een WebP of een GIF kan de
   PDF niet in, dus die gaat eerst door een canvas. Een SVG levert geen
   betrouwbare maat op in elke browser en blijft daarom buiten beeld; hij komt
   bij de overgeslagen bestanden terecht. */
async function prepare(name: string, blob: Blob): Promise<DeckImage | null> {
  const type = blob.type || mimeByExtension[name.split('.').pop()?.toLowerCase() ?? ''] || ''
  if (type === 'image/svg+xml' || /\.svg$/i.test(name)) return null
  const source = URL.createObjectURL(blob)
  try {
    const image = await loadImage(source)
    const width = image.naturalWidth
    const height = image.naturalHeight
    if (width < 1 || height < 1) return null
    if (width > maxSide || height > maxSide || width * height > maxPixels) return null

    let bytes: Uint8Array<ArrayBuffer>
    let mime: 'image/png' | 'image/jpeg'
    if (type === 'image/png' || type === 'image/jpeg') {
      mime = type
      bytes = new Uint8Array(await blob.arrayBuffer())
    } else {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) return null
      context.drawImage(image, 0, 0)
      const converted = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'))
      if (!converted) return null
      mime = 'image/png'
      bytes = new Uint8Array(await converted.arrayBuffer())
    }

    return makeImage({
      key: imageKey(name),
      name: name.split('/').pop() ?? name,
      mime,
      bytes,
      width,
      height,
    })
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(source)
  }
}

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Onbekend beeldformaat.'))
    image.src = url
  })
}

type ImageParts = Omit<DeckImage, 'url'>

function makeImage(parts: ImageParts): DeckImage {
  const blob = new Blob([parts.bytes as unknown as BlobPart], { type: parts.mime })
  return { ...parts, url: URL.createObjectURL(blob) }
}

/** Voegt beelden toe aan de bibliotheek, zonder een bestaand beeld te overschrijven. */
export function addImages(library: ImageLibrary, images: DeckImage[]) {
  const next = new Map(library)
  let added = 0
  for (const image of images) {
    if (next.has(image.key)) {
      URL.revokeObjectURL(image.url)
      continue
    }
    next.set(image.key, image)
    // Ook op de naam alleen, zodat een pad met een map ervoor blijft werken.
    const name = image.key.split('/').pop() ?? ''
    if (name && !next.has(name)) next.set(name, image)
    added += 1
  }
  return { library: next, added }
}

export function clearImages(library: ImageLibrary) {
  const seen = new Set<string>()
  for (const image of library.values()) {
    if (seen.has(image.key)) continue
    seen.add(image.key)
    URL.revokeObjectURL(image.url)
  }
  return new Map<string, DeckImage>()
}

/** Alle beelden, elk één keer, in de volgorde waarin ze zijn toegevoegd. */
export function uniqueImages(library: ImageLibrary) {
  const seen = new Set<string>()
  const images: DeckImage[] = []
  for (const image of library.values()) {
    if (seen.has(image.key)) continue
    seen.add(image.key)
    images.push(image)
  }
  return images
}

/* De beelden blijven in de opslag van de browser staan, zodat ze niet weg zijn
   als je het tabblad sluit. De tekst staat in localStorage; bytes passen daar
   niet in, dus die gaan naar IndexedDB. Lukt dat niet, dan werkt de app gewoon
   verder met de beelden in het geheugen. */

const databaseName = 'presentatie'
const storeName = 'afbeeldingen'

type StoredImage = {
  key: string
  name: string
  mime: DeckImage['mime']
  width: number
  height: number
  bytes: ArrayBuffer
}

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Geen opslag in deze browser.'))
      return
    }
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(storeName)) db.createObjectStore(storeName, { keyPath: 'key' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('De opslag ging niet open.'))
  })
}

function done(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('De opslag weigerde het beeld.'))
    transaction.onabort = () => reject(transaction.error ?? new Error('De opslag is afgebroken.'))
  })
}

export async function rememberImages(library: ImageLibrary): Promise<boolean> {
  const images = uniqueImages(library)
  try {
    const db = await database()
    const transaction = db.transaction(storeName, 'readwrite')
    const store = transaction.objectStore(storeName)
    for (const image of images) {
      store.put({
        key: image.key,
        name: image.name,
        mime: image.mime,
        width: image.width,
        height: image.height,
        bytes: image.bytes.slice().buffer,
      } satisfies StoredImage)
    }
    await done(transaction)
    db.close()
    return true
  } catch {
    // Te groot, geen toestemming of geen IndexedDB: het geheugen is genoeg.
    return false
  }
}

export async function restoreImages(): Promise<ImageLibrary> {
  const library: ImageLibrary = new Map()
  try {
    const db = await database()
    const transaction = db.transaction(storeName, 'readonly')
    const request = transaction.objectStore(storeName).getAll()
    const stored = await new Promise<StoredImage[]>((resolve, reject) => {
      request.onsuccess = () => resolve((request.result ?? []) as StoredImage[])
      request.onerror = () => reject(request.error)
    })
    db.close()
    for (const item of stored) {
      if (!item?.key || !item.bytes) continue
      const image = makeImage({
        key: item.key,
        name: item.name ?? item.key,
        mime: item.mime === 'image/jpeg' ? 'image/jpeg' : 'image/png',
        bytes: new Uint8Array(item.bytes),
        width: item.width,
        height: item.height,
      })
      library.set(image.key, image)
      const name = image.key.split('/').pop() ?? ''
      if (name && !library.has(name)) library.set(name, image)
    }
  } catch {
    // Zonder opgeslagen beelden begint de app met een lege bibliotheek.
  }
  return library
}

export async function forgetImages() {
  try {
    const db = await database()
    const transaction = db.transaction(storeName, 'readwrite')
    transaction.objectStore(storeName).clear()
    await done(transaction)
    db.close()
  } catch {
    // Niets op te ruimen.
  }
}
