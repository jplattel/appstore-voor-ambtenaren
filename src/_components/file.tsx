import type { ComponentChildren } from 'preact'
import { useRef, useState } from 'preact/hooks'

type FileButtonProps = {
  children: ComponentChildren
  accept?: string
  multiple?: boolean
  directory?: boolean
  secondary?: boolean
  disabled?: boolean
  onFiles: (files: FileList | null) => void
}

/* Een echte knop, niet een label om een verborgen veld. Een label is niet met
   het toetsenbord te bereiken en een veld met `hidden` staat niet in de
   tabvolgorde, dus de belangrijkste handeling van deze apps was muiswerk. De
   knop opent hetzelfde veld met een klik, en houdt zo Enter en de spatiebalk. */
export function FileButton({ children, accept, multiple, directory, secondary, disabled, onFiles }: FileButtonProps) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button
        type="button"
        class={secondary ? 'button secondary' : 'button'}
        disabled={disabled}
        onClick={() => input.current?.click()}
      >
        {children}
      </button>
      <input
        ref={(node) => {
          input.current = node
          if (!node) return
          if (directory) {
            node.setAttribute('webkitdirectory', '')
            node.setAttribute('directory', '')
          } else {
            node.removeAttribute('webkitdirectory')
            node.removeAttribute('directory')
          }
        }}
        type="file"
        accept={accept}
        multiple={multiple || directory ? true : undefined}
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => {
          onFiles(event.currentTarget.files)
          event.currentTarget.value = ''
        }}
      />
    </>
  )
}

type DropZoneProps = {
  hint: string
  label: string
  accept?: string
  multiple?: boolean
  directory?: boolean
  extra?: ComponentChildren
  action?: ComponentChildren
  onFiles: (files: FileList | null) => void
  onTransfer?: (transfer: DataTransfer) => void
}

export function DropZone({ hint, label, accept, multiple, directory, extra, action, onFiles, onTransfer }: DropZoneProps) {
  const [over, setOver] = useState(false)
  // dragenter en dragleave vuren ook voor elk kind dat je aanraakt. Een teller
  // houdt bij of de wijzer het vlak echt verlaat; zonder hem knippert het
  // oplichten terwijl je nog boven de knop hangt.
  const depth = useRef(0)

  function enter(event: DragEvent) {
    event.preventDefault()
    depth.current += 1
    setOver(true)
  }

  function leave(event: DragEvent) {
    event.preventDefault()
    depth.current = Math.max(0, depth.current - 1)
    if (depth.current === 0) setOver(false)
  }

  function allow(event: DragEvent) {
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = onTransfer ? 'link' : 'copy'
  }

  function drop(event: DragEvent) {
    event.preventDefault()
    depth.current = 0
    setOver(false)
    if (onTransfer && event.dataTransfer) {
      onTransfer(event.dataTransfer)
      return
    }
    onFiles(event.dataTransfer?.files ?? null)
  }

  const button = action ?? (
    <FileButton accept={accept} multiple={multiple} directory={directory} onFiles={onFiles}>
      {label}
    </FileButton>
  )

  return (
    <section
      class={over ? 'panel dropzone is-over' : 'panel dropzone'}
      onDragEnter={enter}
      onDragLeave={leave}
      onDragOver={allow}
      onDrop={drop}
    >
      <p>{over ? 'Laat los om het hier neer te zetten.' : hint}</p>
      <p class="sr-only" role="status" aria-live="polite">
        {over ? 'Laat los om het bestand hier neer te zetten.' : ''}
      </p>
      {extra ? (
        <p class="actions">
          {button}
          {extra}
        </p>
      ) : (
        button
      )}
    </section>
  )
}
