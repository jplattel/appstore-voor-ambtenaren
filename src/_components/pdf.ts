/* De standaardlettertypen in een PDF (Helvetica) kennen alleen de tekens uit
   West-Europa. Een teken dat erbuiten valt wordt een vraagteken, in plaats van
   een leeg vak of een kapot bestand. Zo staat in elke PDF hetzelfde: geen
   onzichtbare tekens, en een euroteken dat blijft staan als EUR. */
export function pdfSafe(text: string) {
  return text
    .replaceAll('\t', ' ')
    .replaceAll('\u2018', "'")
    .replaceAll('\u2019', "'")
    .replaceAll('\u201c', '"')
    .replaceAll('\u201d', '"')
    .replaceAll('\u2013', '-')
    .replaceAll('\u2014', '-')
    .replaceAll('\u2026', '...')
    .replaceAll('\u20ac', 'EUR')
    .replace(/[^\x20-\x7e\u00a0-\u00ff]/g, '?')
}
