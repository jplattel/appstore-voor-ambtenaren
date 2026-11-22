export const exampleFiles: Record<string, string> = {
  'notulen.md': `# Vergaderverslag

Korte **notitie** over de bijeenkomst op maandag.

## Afspraken

- Het verslag blijft in deze map.
- Zie ook [de actielijst](acties/lijst.md).

> Bewaar een kopie voor het dossier.

| Onderwerp | Status |
| --- | --- |
| Notulen | Klaar |
| Acties | Open |
`,
  'acties/lijst.md': `# Actielijst

- [ ] Verslag rondsturen
- [x] Agenda vaststellen

Een zin met *nadruk* en \`code\`.

Terug naar het [verslag](../notulen.md).
`,
}
