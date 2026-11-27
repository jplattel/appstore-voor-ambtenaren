import { sampleImage } from '@shared/sampleImage'

/**
 * Een nagemaakte handtekening op papier, met een beetje scheef licht. Zo werkt
 * de app meteen zonder dat je zelf een foto hoeft te maken.
 */
export function sampleSignature() {
  return sampleImage('handtekening.jpg', 'image/jpeg', 1400, 700, (context) => {
    context.fillStyle = '#f6f4ee'
    context.fillRect(0, 0, 1400, 700)

    // Ongelijk licht, zoals bij een foto bij het raam.
    const light = context.createLinearGradient(0, 0, 1400, 700)
    light.addColorStop(0, 'rgba(255, 255, 255, 0.55)')
    light.addColorStop(0.55, 'rgba(255, 255, 255, 0)')
    light.addColorStop(1, 'rgba(120, 110, 96, 0.16)')
    context.fillStyle = light
    context.fillRect(0, 0, 1400, 700)

    context.strokeStyle = '#16233f'
    context.lineCap = 'round'
    context.lineJoin = 'round'

    // De lange krul bovenaan.
    context.lineWidth = 9
    context.beginPath()
    context.moveTo(230, 430)
    context.bezierCurveTo(170, 300, 300, 190, 380, 300)
    context.bezierCurveTo(440, 385, 330, 470, 420, 440)
    context.bezierCurveTo(520, 405, 520, 250, 620, 300)
    context.bezierCurveTo(700, 340, 640, 470, 740, 430)
    context.stroke()

    // De tweede letter met een lus.
    context.lineWidth = 8
    context.beginPath()
    context.moveTo(780, 200)
    context.bezierCurveTo(840, 330, 780, 470, 860, 450)
    context.bezierCurveTo(940, 430, 900, 300, 940, 300)
    context.bezierCurveTo(990, 300, 950, 455, 1040, 430)
    context.stroke()

    // De uithaal en de streep eronder.
    context.lineWidth = 7
    context.beginPath()
    context.moveTo(1040, 430)
    context.bezierCurveTo(1110, 410, 1160, 360, 1210, 300)
    context.stroke()

    context.lineWidth = 5
    context.beginPath()
    context.moveTo(260, 545)
    context.bezierCurveTo(520, 570, 900, 560, 1180, 520)
    context.stroke()
  })
}
