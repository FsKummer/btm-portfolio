import { useLanguage } from './useLanguage'

// Draw the four face symbols consistently even when the pixel font lacks a glyph.
const symbols = {
  '□': { name: 'square', path: 'M4 4H16V16H4Z' },
  '✕': { name: 'cross', path: 'M4 4L16 16M16 4L4 16' },
  '○': { name: 'circle', path: 'M17 10a7 7 0 1 1-14 0a7 7 0 1 1 14 0' },
  '△': { name: 'triangle', path: 'M10 3L18 16H2Z' },
} as const

const padArrows = ['D↑', 'D→', 'D↓', 'D←']
export function PadButton({ value }: { value: string }) {
  const { t } = useLanguage()
  const direction = padArrows.indexOf(value)
  if (direction >= 0) {
    const label = 'D-pad ' + value[1]
    return (
      <span className="pad-symbol" role="img" aria-label={label} title={label}>
        <span className="sr-only">{value}</span>
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor">
          <path d="M6 1h8v5h5v8h-5v5H6v-5H1V6h5z" opacity=".35" />
          <path d="M7 1h6v5l-3 3-3-3z" fill="#ffe2a6" transform={`rotate(${90 * direction} 10 10)`} />
        </svg>
      </span>
    )
  }
  const symbol = symbols[value as keyof typeof symbols]
  if (!symbol) return value
  const label = t.controls.shapes[symbol.name]
  return (
    <span className={'pad-symbol ' + symbol.name} role="img" aria-label={label} title={label}>
      <span className="sr-only">{value}</span>
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.3">
        <path d={symbol.path} />
      </svg>
    </span>
  )
}
