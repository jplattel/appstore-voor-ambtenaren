const letters = ['B', 'I', 'N', 'G', 'O']

function lineIds(kind: 'row' | 'col' | 'diag', index: number) {
  if (kind === 'row') return [0, 1, 2, 3, 4].map((col) => index * 5 + col)
  if (kind === 'col') return [0, 1, 2, 3, 4].map((row) => row * 5 + index)
  return index === 0 ? [0, 6, 12, 18, 24] : [4, 8, 12, 16, 20]
}

export function winningLines(marked: ReadonlySet<number>) {
  const lines: string[] = []
  const full = (ids: number[]) => ids.every((id) => marked.has(id))
  for (let row = 0; row < 5; row += 1) {
    if (full(lineIds('row', row))) lines.push(`Rij ${row + 1}`)
  }
  for (let col = 0; col < 5; col += 1) {
    if (full(lineIds('col', col))) lines.push(`Kolom ${letters[col]}`)
  }
  if (full(lineIds('diag', 0))) lines.push('Diagonaal van linksboven')
  if (full(lineIds('diag', 1))) lines.push('Diagonaal van rechtsboven')
  return lines
}
