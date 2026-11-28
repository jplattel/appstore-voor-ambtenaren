/**
 * Een SVG-string als PNG. De browser tekent de SVG op een doek van de
 * gevraagde maat; omdat de SVG vector is, schaalt dat zonder verlies.
 *
 * Twee apps maken een afbeelding die niet uit een bestand komt maar uit
 * getallen: Grafieken uit Excel en Mbox-statistieken. Beide tekenen eerst een
 * SVG en zetten die hier om, zodat ze dezelfde code gebruiken en dezelfde
 * witte ondergrond hebben.
 */
export function svgToPng(
  svg: string,
  width: number,
  height: number,
  scale = 1,
  background = '#ffffff',
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
      const context = canvas.getContext('2d')
      if (!context) {
        reject(new Error('Kon geen afbeelding maken.'))
        return
      }
      context.fillStyle = background
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      canvas.toBlob((blob) => {
        if (blob) resolve(blob)
        else reject(new Error('Kon geen PNG maken.'))
      }, 'image/png')
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Kon de afbeelding niet maken.'))
    }
    image.src = url
  })
}
