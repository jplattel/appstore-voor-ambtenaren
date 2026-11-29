/* De bewerker van een eigen kaart.

   Opzet: per groep een titel en daaronder de regels. Elke regel heeft twee
   velden, de toetsen en wat ze doen. Verplaatsen gaat met knoppen en niet met
   slepen, zodat het ook met het toetsenbord gaat; een lijst die je alleen met
   de muis kunt ordenen, sluit mensen buiten. */

import { emptyRow, emptySection, keysFor, withKeys, type CustomSheet, type Row, type Section } from './sheets'

type EditorProps = {
  sheet: CustomSheet
  onChange: (get: (current: CustomSheet) => CustomSheet) => void
  onDelete: () => void
}

/* "Ctrl + Shift + S" wordt drie toetsen. Een los plusteken tussen twee plussen,
   zoals bij inzoomen, blijft staan als toets in plaats van te verdwijnen. */
export function parseKeys(value: string): string[] {
  const parts = value.split(/\s*\+\s*/)
  return parts
    .map((part) => part.trim())
    .filter((part, index) => part !== '' || (index > 0 && index < parts.length - 1))
    .map((part) => (part === '' ? '+' : part))
}

export function Editor({ sheet, onChange, onDelete }: EditorProps) {
  const platform = sheet.platform

  function keyText(row: Row) {
    return (keysFor(row, platform) ?? []).join(' + ')
  }

  function patchSections(mutate: (sections: Section[]) => Section[]) {
    onChange((current) => ({ ...current, sections: mutate(current.sections) }))
  }

  function patchRow(sectionIndex: number, rowIndex: number, mutate: (row: Row) => Row) {
    patchSections((sections) =>
      sections.map((section, index) =>
        index === sectionIndex
          ? { ...section, rows: section.rows.map((row, position) => (position === rowIndex ? mutate(row) : row)) }
          : section,
      ),
    )
  }

  function moveRow(sectionIndex: number, rowIndex: number, direction: -1 | 1) {
    patchSections((sections) =>
      sections.map((section, index) => {
        if (index !== sectionIndex) return section
        const target = rowIndex + direction
        if (target < 0 || target >= section.rows.length) return section
        const rows = section.rows.slice()
        const moved = rows[rowIndex]
        rows[rowIndex] = rows[target]
        rows[target] = moved
        return { ...section, rows }
      }),
    )
  }

  function moveSection(index: number, direction: -1 | 1) {
    patchSections((sections) => {
      const target = index + direction
      if (target < 0 || target >= sections.length) return sections
      const next = sections.slice()
      const moved = next[index]
      next[index] = next[target]
      next[target] = moved
      return next
    })
  }

  return (
    <section class="panel editor">
      <div class="editor-head">
        <label class="editor-field">
          <span>Naam van de kaart</span>
          <input
            class="field"
            value={sheet.name}
            onInput={(event) => onChange((current) => ({ ...current, name: event.currentTarget.value }))}
          />
        </label>
        <label class="editor-field">
          <span>Eén regel uitleg, onder de titel</span>
          <input
            class="field"
            value={sheet.intro}
            placeholder="Bijvoorbeeld: de sneltoetsen die wij op de afdeling gebruiken"
            onInput={(event) => onChange((current) => ({ ...current, intro: event.currentTarget.value }))}
          />
        </label>
        <p class="meta">
          Deze kaart is voor {platform === 'mac' ? 'macOS' : 'Windows'}. De toetsen komen in de PDF in hetzelfde vakje te
          staan als hier.
        </p>
      </div>

      {sheet.sections.map((section, sectionIndex) => (
        <fieldset class="editor-section" key={sectionIndex}>
          <legend class="sr-only">Groep {sectionIndex + 1}</legend>
          <div class="editor-section-head">
            <label class="editor-field">
              <span>Groep</span>
              <input
                class="field"
                value={section.title}
                onInput={(event) => {
                  const value = event.currentTarget.value
                  patchSections((sections) =>
                    sections.map((entry, index) => (index === sectionIndex ? { ...entry, title: value } : entry)),
                  )
                }}
              />
            </label>
            <div class="editor-buttons">
              <button
                type="button"
                class="icon-button"
                aria-label={`Groep ${sectionIndex + 1} omhoog`}
                disabled={sectionIndex === 0}
                onClick={() => moveSection(sectionIndex, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                class="icon-button"
                aria-label={`Groep ${sectionIndex + 1} omlaag`}
                disabled={sectionIndex === sheet.sections.length - 1}
                onClick={() => moveSection(sectionIndex, 1)}
              >
                ↓
              </button>
              <button
                type="button"
                class="icon-button"
                aria-label={`Groep ${sectionIndex + 1} verwijderen`}
                disabled={sheet.sections.length === 1}
                onClick={() =>
                  patchSections((sections) => sections.filter((_, index) => index !== sectionIndex))
                }
              >
                ×
              </button>
            </div>
          </div>

          <ul class="editor-rows">
            {section.rows.map((row, rowIndex) => (
              <li class="editor-row" key={rowIndex}>
                <input
                  class="field"
                  value={keyText(row)}
                  placeholder="Ctrl + S"
                  aria-label={`Toetsen van regel ${rowIndex + 1} in groep ${sectionIndex + 1}`}
                  onInput={(event) => {
                    const keys = parseKeys(event.currentTarget.value)
                    patchRow(sectionIndex, rowIndex, (entry) => withKeys(entry, platform, keys))
                  }}
                />
                <input
                  class="field"
                  value={row.note}
                  placeholder="Wat de toetsen doen"
                  aria-label={`Omschrijving van regel ${rowIndex + 1} in groep ${sectionIndex + 1}`}
                  onInput={(event) => {
                    const note = event.currentTarget.value
                    patchRow(sectionIndex, rowIndex, (entry) => ({ ...entry, note }))
                  }}
                />
                <div class="editor-buttons">
                  <button
                    type="button"
                    class="icon-button"
                    aria-label={`Regel ${rowIndex + 1} omhoog`}
                    disabled={rowIndex === 0}
                    onClick={() => moveRow(sectionIndex, rowIndex, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    class="icon-button"
                    aria-label={`Regel ${rowIndex + 1} omlaag`}
                    disabled={rowIndex === section.rows.length - 1}
                    onClick={() => moveRow(sectionIndex, rowIndex, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    class="icon-button"
                    aria-label={`Regel ${rowIndex + 1} verwijderen`}
                    onClick={() =>
                      patchSections((sections) =>
                        sections.map((entry, index) =>
                          index === sectionIndex
                            ? { ...entry, rows: entry.rows.filter((_, position) => position !== rowIndex) }
                            : entry,
                        ),
                      )
                    }
                  >
                    ×
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <button
            type="button"
            class="button secondary small"
            onClick={() =>
              patchSections((sections) =>
                sections.map((entry, index) =>
                  index === sectionIndex ? { ...entry, rows: [...entry.rows, emptyRow()] } : entry,
                ),
              )
            }
          >
            Een regel erbij
          </button>
        </fieldset>
      ))}

      <div class="editor-foot">
        <button
          type="button"
          class="button secondary"
          onClick={() => patchSections((sections) => [...sections, emptySection()])}
        >
          Een groep erbij
        </button>
        <button
          type="button"
          class="button secondary"
          onClick={() => {
            if (confirm(`Weet je zeker dat je "${sheet.name}" wilt verwijderen?`)) onDelete()
          }}
        >
          Kaart verwijderen
        </button>
      </div>
    </section>
  )
}
