export type NotifyPermission = NotificationPermission | 'unsupported'

let audioContext: AudioContext | null = null

/** Maakt de audiocontext alvast wakker bij een klik, zodat het geluid later mag spelen. */
export function primeAudio() {
  const context = getAudioContext()
  if (!context) return
  try {
    if (context.state === 'suspended') void context.resume()
  } catch {
    /* Zonder audio werkt de timer ook; alleen het geluid blijft dan stil. */
  }
}

export function notificationPermission(): NotifyPermission {
  if (typeof Notification === 'undefined') return 'unsupported'
  try {
    return Notification.permission
  } catch {
    return 'unsupported'
  }
}

export async function askNotificationPermission(): Promise<NotifyPermission> {
  if (typeof Notification === 'undefined') return 'unsupported'
  try {
    return await Notification.requestPermission()
  } catch {
    return notificationPermission()
  }
}

export function sendNotification(title: string, body: string, tag: string) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  try {
    new Notification(title, { body, tag, silent: true })
  } catch {
    /* Sommige browsers weigeren een melding vanuit file://. De app gaat gewoon door. */
  }
}

export async function playChime() {
  const context = getAudioContext()
  if (!context) return
  try {
    if (context.state === 'suspended') await context.resume()
  } catch {
    return
  }

  const master = context.createGain()
  master.gain.value = 0.2
  master.connect(context.destination)

  const notes = [659.25, 783.99, 987.77]
  for (const offset of [0, 0.7]) {
    notes.forEach((frequency, index) => {
      const start = context.currentTime + offset + index * 0.16
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.setValueAtTime(frequency, start)
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(0.32, start + 0.025)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34)
      oscillator.connect(gain)
      gain.connect(master)
      oscillator.start(start)
      oscillator.stop(start + 0.38)
    })
  }
}

export function vibrate(pattern: number[]) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern)
    }
  } catch {
    /* Trillen is een extraatje en mag nooit een timer laten stoppen. */
  }
}

function getAudioContext(): AudioContext | null {
  if (audioContext) return audioContext
  if (typeof window === 'undefined') return null
  const Constructor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Constructor) return null
  try {
    audioContext = new Constructor()
  } catch {
    return null
  }
  return audioContext
}
