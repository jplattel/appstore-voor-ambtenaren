/* De link moet even in de pagina staan voordat `click()` hem laat werken: een
   losse, nooit ingevoegde anker wordt in een aantal browsers genegeerd. En het
   adres mag niet meteen worden ingetrokken, want de download leest het bestand
   nog terwijl het al weg is. Een minuut is ruim genoeg voor een bestand van
   tientallen megabytes en kost niets. */
export function downloadUrl(url: string, name: string) {
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.append(link)
  link.click()
  link.remove()
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  downloadUrl(url, name)
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export function previewDownload(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  downloadUrl(url, name)
  return url
}
