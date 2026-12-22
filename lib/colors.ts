const INK = '#16130f'
const CHALK = '#ffffff'

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}

/** Black or white, whichever reads better. One of them always passes 4.5:1. */
export function readableOn(background: string) {
  return contrast(background, CHALK) >= contrast(background, INK) ? CHALK : INK
}

/** The team's second color for trim, or black/white when it would vanish into the first. */
export function trimFor(color: string, alt: string) {
  return contrast(color, alt) >= 1.6 ? alt : readableOn(color)
}
