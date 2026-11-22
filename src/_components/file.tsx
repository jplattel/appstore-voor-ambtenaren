import type { ComponentChildren } from 'preact'

type FileButtonProps = {
  children: ComponentChildren
  accept?: string
  multiple?: boolean
  directory?: boolean
  secondary?: boolean
  onFiles: (files: FileList | null) => void
}

export function FileButton({ children, accept, multiple, directory, secondary, onFiles }: FileButtonProps) {
  return (
    <label class={secondary ? 'button secondary' : 'button'}>
      {children}
      <input
        type="file"
        accept={accept}
        multiple={multiple || directory ? true : undefined}
        hidden
        ref={
          directory
            ? (node) => {
                node?.setAttribute('webkitdirectory', '')
                node?.setAttribute('directory', '')
              }
            : undefined
        }
        onChange={(event) => {
          onFiles(event.currentTarget.files)
          event.currentTarget.value = ''
        }}
      />
    </label>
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
  function drop(event: DragEvent) {
    event.preventDefault()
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
    <section class="panel" onDragOver={(event) => event.preventDefault()} onDrop={drop}>
      <p>{hint}</p>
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
