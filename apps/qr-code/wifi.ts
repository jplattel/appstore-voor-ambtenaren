export type WifiSecurity = 'WPA' | 'SAE' | 'WEP' | 'nopass'

export type WifiFields = {
  ssid: string
  password: string
  security: WifiSecurity
  hidden: boolean
}

const filename = 'qr-wifi.png'

export function wifiCode(fields: WifiFields): { value: string; filename: string } | { error: string } {
  const problem = wifiProblem(fields)
  if (problem) return { error: problem }
  return { value: wifiPayload(fields), filename }
}

function wifiProblem(fields: WifiFields) {
  if (fields.ssid === '') return 'Vul de netwerknaam in.'
  if (new TextEncoder().encode(fields.ssid).length > 32) return 'De netwerknaam is te lang.'
  if (fields.security === 'nopass') return null
  if (fields.password === '') return 'Vul het wachtwoord in.'
  if (fields.security === 'WEP') {
    return wepPassword(fields.password)
      ? null
      : 'Een WEP-wachtwoord is 5 of 13 tekens, of 10 of 26 tekens uit 0-9 en a-f.'
  }
  return wpaPassword(fields.password) ? null : 'Een wachtwoord heeft 8 tot 63 tekens.'
}

function wpaPassword(password: string) {
  if (password.length >= 8 && password.length <= 63) return true
  return password.length === 64 && /^[0-9a-fA-F]+$/.test(password)
}

function wepPassword(password: string) {
  if (password.length === 5 || password.length === 13) return true
  return (password.length === 10 || password.length === 26) && /^[0-9a-fA-F]+$/.test(password)
}

function escapeWifi(value: string) {
  return value.replace(/[\\;,":]/g, '\\$&')
}

function wifiPayload(fields: WifiFields) {
  const parts = [`T:${fields.security}`, `S:${escapeWifi(fields.ssid)}`]
  if (fields.security !== 'nopass') parts.push(`P:${escapeWifi(fields.password)}`)
  if (fields.hidden) parts.push('H:true')
  return `WIFI:${parts.join(';')};;`
}
