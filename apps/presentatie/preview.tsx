import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import type { Run, Slide } from './deck'
import { buildSlide, type LookedUpImage, type Paragraph } from './layout'
import type { Palette } from './theme'

/* Het voorbeeld tekent dezelfde vlakken en tekstblokken als de PDF en de
   PowerPoint, op een vel van 960 bij 540. De kaart eromheen schaalt dat vel
   naar de breedte van de kolom. */

export function SlideView({
  slide,
  palette,
  date,
  deckTitle,
  number,
  images,
}: {
  slide: Slide
  palette: Palette
  date: string | null
  deckTitle: string
  number: number
  images?: (src: string) => LookedUpImage | null
}) {
  const elements = buildSlide(slide, palette, { date, deckTitle, number, images })

  return (
    <div
      class="slide-sheet"
      aria-hidden="true"
      style={{ background: palette.background, color: palette.ink }}
    >
      {elements.map((element, index) => {
        if (element.type === 'rect') {
          return (
            <div
              key={index}
              class="slide-rect"
              style={{
                left: `${element.x}px`,
                top: `${element.y}px`,
                width: `${element.w}px`,
                height: `${element.h}px`,
                background: element.fill,
                opacity: element.alpha,
              }}
            />
          )
        }
        if (element.type === 'image') {
          return (
            <img
              key={index}
              class="slide-image"
              src={element.url}
              alt={element.alt}
              style={{
                left: `${element.x}px`,
                top: `${element.y}px`,
                width: `${element.w}px`,
                height: `${element.h}px`,
                objectFit: element.fit === 'cover' ? 'cover' : 'fill',
              }}
            />
          )
        }
        return (
          <div
            key={index}
            class="slide-text"
            style={{
              left: `${element.x}px`,
              top: `${element.y}px`,
              width: `${element.w}px`,
              height: `${element.h}px`,
              justifyContent: element.valign === 'middle' ? 'center' : 'flex-start',
            }}
          >
            {element.paragraphs.map((paragraph, paragraphIndex) => (
              <ParagraphView key={paragraphIndex} paragraph={paragraph} palette={palette} />
            ))}
          </div>
        )
      })}
    </div>
  )
}

function ParagraphView({ paragraph, palette }: { paragraph: Paragraph; palette: Palette }) {
  const style = {
    marginTop: `${paragraph.spaceBefore ?? 0}px`,
    marginBottom: `${paragraph.spaceAfter ?? 0}px`,
    fontSize: `${paragraph.size}px`,
    lineHeight: String(paragraph.lineHeight ?? 1.35),
    fontWeight: paragraph.bold ? 700 : 400,
    fontStyle: paragraph.italic ? 'italic' : 'normal',
    color: paragraph.color,
    textAlign: paragraph.align ?? 'left',
    fontFamily: paragraph.mono ? 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace' : undefined,
    marginLeft: `${(paragraph.indent ?? 0) + (paragraph.hanging ?? 0)}px`,
  } as const

  return (
    <p class="slide-paragraph" style={style}>
      {paragraph.marker ? (
        <span
          class="slide-marker"
          style={{
            width: `${Math.abs(paragraph.hanging ?? paragraph.markerWidth ?? 22)}px`,
            color: paragraph.markerColor ?? paragraph.color,
          }}
        >
          {paragraph.marker}
        </span>
      ) : null}
      <span class="slide-body">
        {paragraph.runs.map((run, index) => (
          <RunView key={index} run={run} palette={palette} />
        ))}
      </span>
    </p>
  )
}

function RunView({ run, palette }: { run: Run; palette: Palette }) {
  if (run.code) {
    return (
      <code
        class="slide-inline-code"
        style={{
          background: palette.codeBackground,
          fontWeight: run.bold ? 700 : 400,
          fontStyle: run.italic ? 'italic' : 'normal',
        }}
      >
        {run.text}
      </code>
    )
  }
  return (
    <span
      style={{
        fontWeight: run.bold ? 700 : undefined,
        fontStyle: run.italic ? 'italic' : undefined,
        textDecoration: run.strike ? 'line-through' : undefined,
      }}
    >
      {run.text}
    </span>
  )
}

/** Schaalt het vel van 960 bij 540 naar de breedte die de kolom biedt. */
export function ScaledSlide({ children, label }: { children: ComponentChildren; label: string }) {
  const frame = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)

  const measure = useCallback(() => {
    const node = frame.current
    if (node) setWidth(node.getBoundingClientRect().width)
  }, [])

  useEffect(() => {
    const node = frame.current
    if (!node) return
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [measure])

  const scale = width > 0 ? width / 960 : 0

  return (
    <div
      class="slide-frame"
      ref={frame}
      style={{ height: width > 0 ? `${(width * 540) / 960}px` : undefined }}
      role="img"
      aria-label={label}
    >
      {scale > 0 ? (
        <div
          class="slide-canvas"
          style={{ transform: `scale(${scale})`, width: '960px', height: '540px' }}
        >
          {children}
        </div>
      ) : null}
    </div>
  )
}
