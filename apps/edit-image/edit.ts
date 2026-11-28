export const maxSide = 8000

export type ImageKind = 'png' | 'jpeg' | 'webp' | 'gif'
export type OutputId = 'png' | 'jpeg' | 'webp'
export type Quarter = 0 | 1 | 2 | 3

export type Adjustments = {
  quarter: Quarter
  flipX: boolean
  flipY: boolean
  straighten: number
  width: number
  height: number
  lock: boolean
  brightness: number
  contrast: number
  saturation: number
  grayscale: boolean
  /* Het bijgesneden deel, in delen van het kader: 0,0 is linksboven en 1,1
     rechtsonder. `null` betekent de hele foto. Bijsnijden verandert de
     breedte en hoogte van de uitvoer mee, en juist daardoor blijft het kader
     waar de foto in past even groot: hetzelfde beeld, een kleiner venster. */
  crop: Crop | null
}

export type Crop = { x: number; y: number; w: number; h: number }

export type MarkKind = 'blur' | 'black'

export type Mark = {
  x: number
  y: number
  w: number
  h: number
  kind: MarkKind
}

export const defaultBlur = 10
export const defaultThickness = 6

export type ShapeKind = 'rect' | 'ellipse' | 'arrow' | 'text'

export type Shape = {
  kind: ShapeKind
  x1: number
  y1: number
  x2: number
  y2: number
  text: string
  color: string
}

export const inks = [
  { id: 'black', label: 'Zwart', value: '#1c1917' },
  { id: 'white', label: 'Wit', value: '#ffffff' },
  { id: 'red', label: 'Rood', value: '#b42318' },
  { id: 'blue', label: 'Blauw', value: '#154273' },
  { id: 'yellow', label: 'Geel', value: '#f4c430' },
] as const

export const defaultInk = inks[3].value

export const outputs = [
  { id: 'png', label: 'PNG', mime: 'image/png', extension: 'png', detail: 'Houdt transparantie.' },
  { id: 'jpeg', label: 'JPEG', mime: 'image/jpeg', extension: 'jpg', detail: 'Doorzichtige pixels worden wit.' },
  { id: 'webp', label: 'WebP', mime: 'image/webp', extension: 'webp', detail: 'Houdt transparantie en is meestal kleiner.' },
] as const

const byType: Record<string, ImageKind> = {
  'image/png': 'png',
  'image/jpeg': 'jpeg',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

const byExtension: Record<string, ImageKind> = {
  png: 'png',
  jpg: 'jpeg',
  jpeg: 'jpeg',
  webp: 'webp',
  gif: 'gif',
}

export function detectImage(file: File): ImageKind | null {
  return byType[file.type] ?? byExtension[file.name.split('.').pop()?.toLowerCase() ?? ''] ?? null
}

export function suggestedOutput(kind: ImageKind): OutputId {
  if (kind === 'jpeg') return 'jpeg'
  if (kind === 'webp') return 'webp'
  return 'png'
}

export function outputOf(id: OutputId) {
  return outputs.find((output) => output.id === id) ?? outputs[0]
}

export function outputName(filename: string, extension: string) {
  const stem = filename.replace(/\.[^.]+$/, '') || 'afbeelding'
  return `${stem}-bewerkt.${extension}`
}

export function neutral(width: number, height: number): Adjustments {
  return {
    quarter: 0,
    flipX: false,
    flipY: false,
    straighten: 0,
    width,
    height,
    lock: true,
    brightness: 100,
    contrast: 100,
    saturation: 100,
    grayscale: false,
    crop: null,
  }
}

export function turnQuarter(quarter: Quarter, direction: 1 | -1): Quarter {
  return ((quarter + direction + 4) % 4) as Quarter
}

export function aspect(width: number, height: number, quarter: number) {
  const orientedWidth = quarter % 2 ? height : width
  const orientedHeight = quarter % 2 ? width : height
  return orientedWidth / orientedHeight || 1
}

export function markFromPoints(
  start: { x: number; y: number },
  end: { x: number; y: number },
  kind: MarkKind,
): Mark {
  const x1 = clamp01(start.x)
  const y1 = clamp01(start.y)
  const x2 = clamp01(end.x)
  const y2 = clamp01(end.y)
  return { kind, x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) }
}

export function turnMarks(marks: Mark[], direction: 1 | -1) {
  return marks.map((mark) => (direction === 1 ? turnMarkClockwise(mark) : turnMarkCounter(mark)))
}

export function flipMarks(marks: Mark[], axis: 'x' | 'y') {
  return marks.map((mark) =>
    axis === 'x'
      ? { ...mark, x: 1 - (mark.x + mark.w) }
      : { ...mark, y: 1 - (mark.y + mark.h) },
  )
}

export function shapeFromPoints(
  start: { x: number; y: number },
  end: { x: number; y: number },
  kind: ShapeKind,
  color: string,
  text: string,
): Shape {
  return {
    kind,
    x1: clamp01(start.x),
    y1: clamp01(start.y),
    x2: clamp01(end.x),
    y2: clamp01(end.y),
    color,
    text,
  }
}

export function turnShapes(shapes: Shape[], direction: 1 | -1) {
  return shapes.map((shape) => {
    const start = turnPoint(shape.x1, shape.y1, direction)
    const end = turnPoint(shape.x2, shape.y2, direction)
    return { ...shape, x1: start.x, y1: start.y, x2: end.x, y2: end.y }
  })
}

/* Het bijgesneden deel draait en spiegelt mee met de foto, zodat hetzelfde stuk
   beeld gekozen blijft als je daarna nog een kwartslag maakt. */
export function turnCrop(crop: Crop | null, direction: 1 | -1) {
  if (!crop) return null
  return direction === 1
    ? { x: 1 - (crop.y + crop.h), y: crop.x, w: crop.h, h: crop.w }
    : { x: crop.y, y: 1 - (crop.x + crop.w), w: crop.h, h: crop.w }
}

export function flipCrop(crop: Crop | null, axis: 'x' | 'y') {
  if (!crop) return null
  return axis === 'x'
    ? { ...crop, x: 1 - (crop.x + crop.w) }
    : { ...crop, y: 1 - (crop.y + crop.h) }
}

export function flipShapes(shapes: Shape[], axis: 'x' | 'y') {
  return shapes.map((shape) =>
    axis === 'x'
      ? { ...shape, x1: 1 - shape.x1, x2: 1 - shape.x2 }
      : { ...shape, y1: 1 - shape.y1, y2: 1 - shape.y2 },
  )
}

export function sizeError(width: number, height: number) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    return 'Vul een breedte en hoogte in pixels in.'
  }
  if (width > maxSide || height > maxSide) {
    return `Breedte en hoogte mogen hoogstens ${maxSide} pixels zijn.`
  }
  return null
}

export function loadImage(file: File) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Kon de afbeelding niet lezen.'))
    }
    image.src = url
  })
}

export function previewCopy(image: CanvasImageSource, width: number, height: number) {
  const scale = Math.min(1, 1600 / Math.max(width, height, 1))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Kon de afbeelding niet tekenen.')
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas
}

export function previewPixels(width: number, height: number) {
  const longest = Math.max(width, height, 1)
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const target = Math.min(1600, Math.max(longest, 1200) * dpr)
  const scale = target / longest
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

export function paintEdit(
  canvas: HTMLCanvasElement,
  image: CanvasImageSource,
  edit: Adjustments,
  pixelWidth: number,
  pixelHeight: number,
  fillWhite: boolean,
  marks: Mark[] = [],
  blurStrength = defaultBlur,
  outline = false,
  shapes: Shape[] = [],
  thickness = defaultThickness,
  overlay: { x1: number; y1: number; x2: number; y2: number } | null = null,
) {
  const crop = cropOf(edit.crop)
  canvas.width = pixelWidth
  canvas.height = pixelHeight
  const context = canvas.getContext('2d')
  if (!context) return false
  if (!crop) {
    drawEdit(context, image, edit, pixelWidth, pixelHeight, fillWhite)
    applyMarks(context, canvas, marks, blurStrength, outline)
    applyShapes(context, canvas.width, canvas.height, shapes, thickness)
  } else {
    /* Eerst het hele kader tekenen, dan het gekozen deel eruit knippen. De
       vlakken en tekeningen staan in hetzelfde kader, dus die schuiven mee het
       kleinere beeld in. */
    const frame = frameOf(crop, pixelWidth, pixelHeight)
    const whole = document.createElement('canvas')
    whole.width = frame.width
    whole.height = frame.height
    const source = whole.getContext('2d')
    if (!source) return false
    drawEdit(source, image, edit, frame.width, frame.height, fillWhite)
    applyMarks(source, whole, marks, blurStrength, outline)
    applyShapes(source, frame.width, frame.height, shapes, thickness)
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(
      whole,
      Math.round(crop.x * frame.width),
      Math.round(crop.y * frame.height),
      Math.max(1, Math.round(crop.w * frame.width)),
      Math.max(1, Math.round(crop.h * frame.height)),
      0,
      0,
      pixelWidth,
      pixelHeight,
    )
  }
  if (overlay) drawOverlay(context, pixelWidth, pixelHeight, overlay)
  return true
}

/* Het kader waar de foto in past, teruggerekend uit het uitvoerformaat en het
   bijgesneden deel. Beide schalen mee, dus het kader blijft gelijk en de foto
   verspringt niet als je een tweede keer bijsnijdt. */
function frameOf(crop: Crop, width: number, height: number) {
  const frameWidth = width / crop.w
  const frameHeight = height / crop.h
  const cap = Math.min(1, 16000 / Math.max(frameWidth, frameHeight, 1))
  return {
    width: Math.max(1, Math.round(frameWidth * cap)),
    height: Math.max(1, Math.round(frameHeight * cap)),
  }
}

export function cropOf(crop: Crop | null): Crop | null {
  if (!crop) return null
  const x = Math.min(1, Math.max(0, crop.x))
  const y = Math.min(1, Math.max(0, crop.y))
  const w = Math.min(1 - x, Math.max(0, crop.w))
  const h = Math.min(1 - y, Math.max(0, crop.h))
  if (w < 0.005 || h < 0.005) return null
  return { x, y, w, h }
}

/* Het sleepkader van het bijsnijden: buiten het kader dimmen, binnen een
   streeplijn. Dit staat op het canvas zelf, dus de maten zijn pixels van het
   voorbeeld en niet van de foto. */
function drawOverlay(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  box: { x1: number; y1: number; x2: number; y2: number },
) {
  const x = Math.min(box.x1, box.x2) * width
  const y = Math.min(box.y1, box.y2) * height
  const w = Math.abs(box.x2 - box.x1) * width
  const h = Math.abs(box.y2 - box.y1) * height
  if (w < 1 || h < 1) return
  context.save()
  context.filter = 'none'
  context.fillStyle = 'rgba(0, 0, 0, 0.45)'
  context.beginPath()
  context.rect(0, 0, width, height)
  context.rect(x, y, w, h)
  context.fill('evenodd')
  const line = Math.max(2, Math.round(width / 400))
  context.setLineDash([line * 4, line * 3])
  context.lineWidth = line
  context.strokeStyle = '#ffffff'
  context.strokeRect(x, y, w, h)
  context.restore()
}

export function exportEdit(
  image: CanvasImageSource,
  edit: Adjustments,
  mime: string,
  quality: number,
  marks: Mark[] = [],
  blurStrength = defaultBlur,
  shapes: Shape[] = [],
  thickness = defaultThickness,
) {
  const problem = sizeError(edit.width, edit.height)
  if (problem) return Promise.reject(new Error(problem))
  const canvas = document.createElement('canvas')
  if (
    !paintEdit(
      canvas,
      image,
      edit,
      edit.width,
      edit.height,
      mime === 'image/jpeg',
      marks,
      blurStrength,
      false,
      shapes,
      thickness,
    )
  ) {
    return Promise.reject(new Error('Kon de afbeelding niet maken.'))
  }
  const amount = Math.min(1, Math.max(0, quality))
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('Kon de afbeelding niet maken.'))
      },
      mime,
      amount,
    )
  })
}

function drawEdit(
  context: CanvasRenderingContext2D,
  image: CanvasImageSource,
  edit: Adjustments,
  width: number,
  height: number,
  fillWhite: boolean,
) {
  context.clearRect(0, 0, width, height)
  if (fillWhite) {
    context.fillStyle = '#fff'
    context.fillRect(0, 0, width, height)
  }
  const straighten = Math.min(45, Math.max(-45, edit.straighten || 0))
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.save()
  context.filter = filterOf(edit)
  const cover = coverScale(width, height, straighten)
  context.translate(width / 2, height / 2)
  context.rotate((straighten * Math.PI) / 180)
  context.scale(cover, cover)
  context.scale(edit.flipX ? -1 : 1, edit.flipY ? -1 : 1)
  context.rotate((edit.quarter * Math.PI) / 2)
  const swapped = edit.quarter % 2 === 1
  const drawWidth = swapped ? height : width
  const drawHeight = swapped ? width : height
  context.drawImage(image, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight)
  context.restore()
}

function applyMarks(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  marks: Mark[],
  blurStrength: number,
  outline: boolean,
) {
  if (marks.length === 0) return
  const radius = blurRadius(blurStrength, canvas.width, canvas.height)
  context.save()
  context.filter = 'none'
  for (const mark of marks) {
    const box = pixelBox(mark, canvas.width, canvas.height)
    if (!box) continue
    if (mark.kind === 'black') {
      context.fillStyle = '#000'
      context.fillRect(box.x, box.y, box.w, box.h)
    } else {
      blurBox(context, canvas, box, radius)
    }
    if (outline) strokeBox(context, canvas.width, box)
  }
  context.restore()
}

function blurBox(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  box: PixelBox,
  radius: number,
) {
  const pad = Math.ceil(radius * 3)
  const temp = document.createElement('canvas')
  temp.width = box.w + pad * 2
  temp.height = box.h + pad * 2
  const source = temp.getContext('2d')
  if (!source) return
  source.drawImage(canvas, -(box.x - pad), -(box.y - pad))
  const blurred = document.createElement('canvas')
  blurred.width = temp.width
  blurred.height = temp.height
  const soft = blurred.getContext('2d')
  if (!soft) return
  soft.filter = `blur(${radius}px)`
  soft.drawImage(temp, 0, 0)
  context.save()
  context.beginPath()
  context.rect(box.x, box.y, box.w, box.h)
  context.clip()
  context.drawImage(blurred, pad, pad, box.w, box.h, box.x, box.y, box.w, box.h)
  context.restore()
}

function strokeBox(context: CanvasRenderingContext2D, canvasWidth: number, box: PixelBox) {
  const line = Math.max(2, Math.round(canvasWidth / 500))
  context.save()
  context.strokeStyle = '#154273'
  context.lineWidth = line
  context.strokeRect(box.x + line / 2, box.y + line / 2, Math.max(1, box.w - line), Math.max(1, box.h - line))
  context.restore()
}

function applyShapes(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  shapes: Shape[],
  thickness: number,
) {
  if (shapes.length === 0) return
  const line = strokeWidth(thickness, width, height)
  context.save()
  context.filter = 'none'
  context.lineWidth = line
  context.lineCap = 'round'
  context.lineJoin = 'round'
  for (const shape of shapes) drawShape(context, shape, width, height, line)
  context.restore()
}

function drawShape(
  context: CanvasRenderingContext2D,
  shape: Shape,
  width: number,
  height: number,
  line: number,
) {
  const x1 = shape.x1 * width
  const y1 = shape.y1 * height
  const x2 = shape.x2 * width
  const y2 = shape.y2 * height
  const left = Math.min(x1, x2)
  const top = Math.min(y1, y2)
  const boxWidth = Math.abs(x2 - x1)
  const boxHeight = Math.abs(y2 - y1)
  context.lineWidth = line
  context.strokeStyle = shape.color
  context.fillStyle = shape.color
  if (shape.kind === 'arrow') {
    drawArrow(context, x1, y1, x2, y2, line)
    return
  }
  if (boxWidth < 1 || boxHeight < 1) return
  if (shape.kind === 'ellipse') {
    context.beginPath()
    context.ellipse(left + boxWidth / 2, top + boxHeight / 2, boxWidth / 2, boxHeight / 2, 0, 0, Math.PI * 2)
    context.stroke()
    return
  }
  context.strokeRect(left, top, boxWidth, boxHeight)
  if (shape.kind === 'text') drawLabel(context, shape.text, left, top, boxWidth, boxHeight, line, shape.color)
}

function drawArrow(
  context: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  line: number,
) {
  const length = Math.hypot(x2 - x1, y2 - y1)
  if (length < 1) return
  const angle = Math.atan2(y2 - y1, x2 - x1)
  const head = Math.min(line * 4, length * 0.65)
  const tipX = x2 - Math.cos(angle) * head * 0.55
  const tipY = y2 - Math.sin(angle) * head * 0.55
  context.beginPath()
  context.moveTo(x1, y1)
  context.lineTo(tipX, tipY)
  context.stroke()
  context.beginPath()
  context.moveTo(x2, y2)
  context.lineTo(x2 - head * Math.cos(angle - Math.PI / 7), y2 - head * Math.sin(angle - Math.PI / 7))
  context.lineTo(x2 - head * Math.cos(angle + Math.PI / 7), y2 - head * Math.sin(angle + Math.PI / 7))
  context.closePath()
  context.fill()
}

function drawLabel(
  context: CanvasRenderingContext2D,
  text: string,
  left: number,
  top: number,
  boxWidth: number,
  boxHeight: number,
  line: number,
  color: string,
) {
  const label = text.trim()
  if (!label) return
  const pad = line + 4
  const innerWidth = Math.max(1, boxWidth - pad * 2)
  const innerHeight = Math.max(1, boxHeight - pad * 2)
  let size = Math.max(8, innerHeight * 0.72)
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.font = fontOf(size)
  const measured = context.measureText(label).width
  if (measured > innerWidth) size = Math.max(8, (size * innerWidth) / measured)
  context.font = fontOf(size)
  context.lineWidth = Math.max(2, size / 8)
  context.strokeStyle = outlineFor(color)
  context.strokeText(label, left + boxWidth / 2, top + boxHeight / 2)
  context.fillStyle = color
  context.fillText(label, left + boxWidth / 2, top + boxHeight / 2)
}

function fontOf(size: number) {
  return `600 ${Math.round(size)}px "Segoe UI", system-ui, sans-serif`
}

function outlineFor(color: string) {
  const hex = /^#([\da-f]{6})$/i.exec(color)
  if (!hex) return '#ffffff'
  const value = Number.parseInt(hex[1], 16)
  const red = (value >> 16) & 255
  const green = (value >> 8) & 255
  const blue = value & 255
  const luminance = (0.299 * red + 0.587 * green + 0.114 * blue) / 255
  return luminance > 0.65 ? '#1c1917' : '#ffffff'
}

function strokeWidth(thickness: number, width: number, height: number) {
  const amount = Math.min(16, Math.max(2, Math.round(thickness) || 0))
  return Math.max(2, Math.round((amount / 200) * Math.min(width, height)))
}

function turnPoint(x: number, y: number, direction: 1 | -1) {
  return direction === 1 ? { x: 1 - y, y: x } : { x: y, y: 1 - x }
}

function blurRadius(strength: number, width: number, height: number) {
  const amount = Math.min(30, Math.max(2, Math.round(strength) || 0))
  return Math.max(1, Math.round((amount / 100) * Math.min(width, height)))
}

type PixelBox = { x: number; y: number; w: number; h: number }

function pixelBox(mark: Mark, width: number, height: number): PixelBox | null {
  if (mark.w <= 0 || mark.h <= 0) return null
  const x = Math.max(0, Math.min(width - 1, Math.round(mark.x * width)))
  const y = Math.max(0, Math.min(height - 1, Math.round(mark.y * height)))
  const right = Math.max(x + 1, Math.min(width, Math.round((mark.x + mark.w) * width)))
  const bottom = Math.max(y + 1, Math.min(height, Math.round((mark.y + mark.h) * height)))
  if (right <= x || bottom <= y) return null
  return { x, y, w: right - x, h: bottom - y }
}

function turnMarkClockwise(mark: Mark): Mark {
  return { ...mark, x: 1 - (mark.y + mark.h), y: mark.x, w: mark.h, h: mark.w }
}

function turnMarkCounter(mark: Mark): Mark {
  return { ...mark, x: mark.y, y: 1 - (mark.x + mark.w), w: mark.h, h: mark.w }
}

function clamp01(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, value))
}

function filterOf(edit: Adjustments) {
  const brightness = clampPercent(edit.brightness)
  const contrast = clampPercent(edit.contrast)
  const saturation = clampPercent(edit.saturation)
  const parts = [`brightness(${brightness}%)`, `contrast(${contrast}%)`, `saturate(${saturation}%)`]
  if (edit.grayscale) parts.push('grayscale(1)')
  return parts.join(' ')
}

function clampPercent(value: number) {
  if (!Number.isFinite(value)) return 100
  return Math.min(200, Math.max(0, Math.round(value)))
}

function coverScale(width: number, height: number, degrees: number) {
  if (!degrees || width < 1 || height < 1) return 1
  const radians = (Math.abs(degrees) * Math.PI) / 180
  const cos = Math.abs(Math.cos(radians))
  const sin = Math.abs(Math.sin(radians))
  return Math.max(cos + (sin * height) / width, cos + (sin * width) / height)
}
