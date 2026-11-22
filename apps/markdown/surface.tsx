import { memo } from 'preact/compat'
import { useEffect, useRef } from 'preact/hooks'
import { hydrateImages } from './render'
import type { TreeNode } from './tree'

type ImageLookup = { current: (src: string) => Promise<string | null> }
type ClickHandler = { current: (event: MouseEvent) => void }
type EditHandler = { current: () => void }
type Box = { current: HTMLDivElement | null }

export function TreeList({
  nodes,
  open,
  selected,
  flat,
  onToggle,
  onOpen,
}: {
  nodes: TreeNode[]
  open: Set<string>
  selected: string | null
  flat: boolean
  onToggle: (path: string) => void
  onOpen: (path: string) => void
}) {
  return (
    <ul class="tree">
      {nodes.map((node) => {
        if (node.kind === 'dir') {
          const expanded = open.has(node.path)
          return (
            <li key={node.path}>
              <button type="button" class="secondary" aria-expanded={expanded} onClick={() => onToggle(node.path)}>
                {expanded ? '▾' : '▸'} {node.name}
              </button>
              {expanded ? (
                <TreeList nodes={node.children} open={open} selected={selected} flat={false} onToggle={onToggle} onOpen={onOpen} />
              ) : null}
            </li>
          )
        }
        const label = flat ? node.path : node.name
        if (!node.markdown) {
          return (
            <li key={node.path}>
              <span class="tree-plain" title="Alleen Markdown kan worden geopend.">
                {label}
              </span>
            </li>
          )
        }
        return (
          <li key={node.path}>
            <button
              type="button"
              class={node.path === selected ? undefined : 'secondary'}
              aria-current={node.path === selected ? 'true' : undefined}
              onClick={() => onOpen(node.path)}
            >
              {label}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export const Preview = memo(
  function Preview({
    html,
    stamp,
    images,
    click,
  }: {
    html: string
    stamp: string
    images: ImageLookup
    click: ClickHandler
  }) {
    const local = useRef<HTMLDivElement>(null)
    useImageHtml(local, html, stamp, images, false)
    return <div ref={local} class="prose preview" aria-label="Weergave" onClick={(event) => click.current(event)} />
  },
  (prev, next) => prev.html === next.html && prev.stamp === next.stamp,
)

export const RichText = memo(
  function RichText({
    html,
    stamp,
    images,
    edit,
    box,
  }: {
    html: string
    stamp: string
    images: ImageLookup
    edit: EditHandler
    box: Box
  }) {
    const local = useRef<HTMLDivElement>(null)
    useEffect(() => {
      box.current = local.current
      return () => {
        if (box.current === local.current) box.current = null
      }
    }, [box])
    useImageHtml(local, html, stamp, images, true)
    return (
      <div
        ref={local}
        class="prose rich"
        contentEditable
        role="textbox"
        aria-multiline="true"
        aria-label="Opmaak"
        onInput={() => edit.current()}
        onChange={() => edit.current()}
      />
    )
  },
  (prev, next) => prev.html === next.html && prev.stamp === next.stamp,
)

function useImageHtml(
  local: { current: HTMLDivElement | null },
  html: string,
  stamp: string,
  images: ImageLookup,
  editable: boolean,
) {
  useEffect(() => {
    const node = local.current
    if (!node) return
    const urls: string[] = []
    let cancel = false
    node.innerHTML = html
    if (editable) {
      for (const input of node.querySelectorAll('input[type="checkbox"]')) input.removeAttribute('disabled')
    }
    void hydrateImages(node, async (src) => {
      const url = await images.current(src)
      if (!url) return null
      if (cancel) {
        URL.revokeObjectURL(url)
        return null
      }
      urls.push(url)
      return url
    })
    return () => {
      cancel = true
      for (const url of urls) URL.revokeObjectURL(url)
    }
  }, [local, html, stamp, images, editable])
}
