import { wordWidth } from '../../components/swipe/titleSize'

// Inside a @container, for a narrow screen or a large text: only as big as its longest word fits. A
// word too long even for that breaks before it gets too small to read.
export function fitTitle(title: string, size: string, sides: string) {
  return { fontSize: `max(0.75rem, min(${size}, (100cqw - ${sides}) / ${wordWidth(title)}))` }
}
