import { wordWidth } from '../../components/swipe/titleSize'

// On a narrow screen or with a large text, only as big as its longest word fits in the @container. A
// word too long even for that breaks before it gets too small to read. With some room to spare,
// because the width is of the title font and the text one is a bit wider.
export function fitWord(text: string, size: string) {
  return { fontSize: `max(0.75rem, min(${size}, 100cqw / ${1.08 * wordWidth(text)}))` }
}
