import { PDFDocument } from 'pdf-lib'

/**
 * Een klein voorbeeld met twee fotopagina's. Echte foto's zijn te groot om mee
 * te leveren, dus tekenen we ruis: dat lijkt op een foto en levert een PDF op
 * die duidelijk kleiner kan.
 */
export async function samplePdf() {
  const pdf = await PDFDocument.create()
  for (let index = 0; index < 2; index += 1) {
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 1700
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Kon het voorbeeld niet maken.')
    const pixels = context.createImageData(canvas.width, canvas.height)
    let seed = index + 1
    for (let offset = 0; offset < pixels.data.length; offset += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0
      pixels.data[offset] = seed & 255
      pixels.data[offset + 1] = (seed >>> 8) & 255
      pixels.data[offset + 2] = (seed >>> 16) & 255
      pixels.data[offset + 3] = 255
    }
    context.putImageData(pixels, 0, 0)
    context.fillStyle = '#ffffff'
    context.fillRect(80, 90, 1040, 190)
    context.fillStyle = '#154273'
    context.font = 'bold 64px sans-serif'
    context.fillText(`Voorbeeldpagina ${index + 1}`, 120, 210)

    const jpeg = await toJpeg(canvas)
    const image = await pdf.embedJpg(new Uint8Array(await jpeg.arrayBuffer()))
    const sheet = pdf.addPage([595, 842])
    sheet.drawImage(image, { x: 0, y: 0, width: 595, height: 842 })
  }
  const bytes = await pdf.save()
  return new File([new Uint8Array(bytes)], 'voorbeeld.pdf', { type: 'application/pdf' })
}

function toJpeg(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('Kon het voorbeeld niet maken.'))
      },
      'image/jpeg',
      0.95,
    )
  })
}
