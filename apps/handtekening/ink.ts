export type InkColor = 'black' | 'blue'

export type Settings = {
  /** Alles lichter dan dit wordt helemaal doorzichtig. */
  level: number
  color: InkColor
}

export type Extracted = {
  canvas: HTMLCanvasElement
  /** Deel van de oppervlakte dat inkt is; 0 betekent een lege foto. */
  coverage: number
}

/** Groter dan dit heeft geen zin: een handtekening is geen muurschildering. */
const maxSide = 2200
const inks: Record<InkColor, [number, number, number]> = {
  black: [17, 24, 39],
  blue: [22, 49, 122],
}

/** Leest de foto en maakt hem klein genoeg om snel door te rekenen. */
export async function readPhoto(file: File) {
  const source = await decode(file)
  const scale = Math.min(1, maxSide / Math.max(source.width, source.height, 1))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(source.width * scale))
  canvas.height = Math.max(1, Math.round(source.height * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Kon de foto niet openen.')
  // Een JPEG kent geen transparantie; eerst wit, anders wordt de achtergrond zwart.
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  if (source instanceof ImageBitmap) source.close()
  return canvas
}

/**
 * Zet de donkerte van elke pixel om in doorzichtigheid. Het papier wordt
 * doorzichtig, de inkt houdt een vaste kleur. Daarna gaat alles buiten de inkt
 * weg, zodat de afbeelding precies zo groot is als de handtekening.
 */
export function extract(source: HTMLCanvasElement, settings: Settings): Extracted {
  const context = source.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Kon de foto niet lezen.')
  const { width, height } = source
  if (width === 0 || height === 0) throw new Error('Deze foto is leeg.')

  const pixels = context.getImageData(0, 0, width, height)
  const data = pixels.data
  const [red, green, blue] = inks[settings.color]
  const out = context.createImageData(width, height)
  const target = out.data

  let inked = 0
  let left = width
  let top = height
  let right = -1
  let bottom = -1

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4
      const lum = 0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2]
      const alpha = alphaOf(lum, settings.level)
      target[index] = red
      target[index + 1] = green
      target[index + 2] = blue
      target[index + 3] = alpha
      if (alpha < 8) continue
      inked += 1
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      if (y > bottom) bottom = y
    }
  }

  const canvas = document.createElement('canvas')
  if (right < left || bottom < top) {
    // Niets donker genoeg: geef een leeg doek terug, zodat de app dat kan zeggen.
    canvas.width = 1
    canvas.height = 1
    return { canvas, coverage: 0 }
  }

  const pad = Math.round(Math.max(4, Math.min(width, height) * 0.02))
  left = Math.max(0, left - pad)
  top = Math.max(0, top - pad)
  right = Math.min(width - 1, right + pad)
  bottom = Math.min(height - 1, bottom + pad)

  const full = document.createElement('canvas')
  full.width = width
  full.height = height
  const fullContext = full.getContext('2d')
  if (!fullContext) throw new Error('Kon de foto niet verwerken.')
  fullContext.putImageData(out, 0, 0)

  canvas.width = right - left + 1
  canvas.height = bottom - top + 1
  const cropped = canvas.getContext('2d')
  if (!cropped) throw new Error('Kon de foto niet verwerken.')
  cropped.drawImage(full, left, top, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height)

  return { canvas, coverage: inked / (width * height) }
}

export function pngOf(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('Kon geen PNG maken.'))
      },
      'image/png',
    )
  })
}

/** De donkerte onder de drempel valt weg; wat erboven zit wordt inkt. */
function alphaOf(lum: number, level: number) {
  const darkness = 255 - lum
  if (darkness <= level) return 0
  const share = (darkness - level) / Math.max(1, 255 - level)
  // De exponent trekt de tussenliggende grijstinten iets op, zodat de rand van
  // een streek niet meteen wegvalt. Dat houdt de handtekening vloeiend.
  return Math.round(Math.pow(share, 0.75) * 255)
}

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file)
    } catch {
      // Sommige formaten gaan niet door createImageBitmap; de gewone img lukt vaak wel.
    }
  }
  return decodeWithImage(file)
}

function decodeWithImage(file: File) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error(`${file.name} is geen afbeelding die deze browser leest.`))
    }
    image.src = url
  })
}
