export type TitleSize = 'lg' | 'md' | 'sm'

const words = (title: string) => title.split(/\s+/)

export function titleSize(title: string): TitleSize {
  const longest = Math.max(...words(title).map((word) => word.length))
  if (longest > 15 || title.length > 70) return 'sm'
  if (longest > 12 || title.length > 40) return 'md'
  return 'lg'
}

// In em of the title font without letter spacing, rounded up within each group.
const LETTER_WIDTHS: [RegExp, number][] = [
  [/[ijlíI.,:()']/, 0.25],
  [/[frtJ/-]/, 0.4],
  [/[bdgopqó]/, 0.63],
  [/[mwM]/, 0.9],
  [/[W%]/, 0.96],
  [/[CGOQÓ]/, 0.76],
  [/[\p{Lu}\d&]/u, 0.69],
]
const OTHER_LETTER_WIDTH = 0.6

// Of text-lg, the title with the loosest one: whoever does not say is never left short.
const LOOSEST_SPACING = -0.012

function letterWidth(letter: string): number {
  return LETTER_WIDTHS.find(([group]) => group.test(letter))?.[1] ?? OTHER_LETTER_WIDTH
}

// Of the longest one, in em: with it the title is as large as it can be without breaking a word.
export function wordWidth(title: string, letterSpacing = LOOSEST_SPACING): number {
  return Math.max(
    ...words(title).map((word) =>
      [...word].reduce((sum, letter) => sum + letterWidth(letter) + letterSpacing, 0),
    ),
  )
}
