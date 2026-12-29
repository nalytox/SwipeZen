import { describe, expect, it } from 'vitest'
import { titleSize, wordWidth } from '../../../src/components/swipe/titleSize'

const word = (letters: number) => 'a'.repeat(letters)
// Short words, so that only the total counts.
const total = (letters: number) => 'casa '.repeat(20).slice(0, letters - 1) + 'o'

describe('titleSize', () => {
  it.each([
    [12, 'lg'],
    [13, 'md'],
    [15, 'md'],
    [16, 'sm'],
  ])('con una palabra de %i letras es %s', (letters, size) => {
    expect(titleSize(word(letters))).toBe(size)
    expect(titleSize(`Jefe ${word(letters)}`)).toBe(size)
  })

  it.each([
    [40, 'lg'],
    [41, 'md'],
    [70, 'md'],
    [71, 'sm'],
  ])('con %i letras en total es %s', (letters, size) => {
    expect(total(letters)).toHaveLength(letters)
    expect(titleSize(total(letters))).toBe(size)
  })

  it('manda la palabra más larga, no la primera', () => {
    expect(titleSize('Analista de datos')).toBe('lg')
    expect(titleSize('Técnico electromecánico')).toBe('md')
    expect(titleSize('Jefa de telecomunicaciones')).toBe('sm')
  })
})

describe('wordWidth', () => {
  // Widths in em of the title font at weight 600, with the letter spacing of the card.
  it.each([
    ['Programadora', 6.56],
    ['mantenimiento', 6.81],
    ['Administrativa', 6.46],
    ['Community Manager', 5.24],
    ['Telecomunicaciones', 9.44],
    ['COORDINADORA DE BODEGA', 7.55],
    ['Administrador/a de obra', 7.27],
  ])('%s: la palabra más larga cabe, y sin achicarla de más', (title, real) => {
    const estimated = wordWidth(title, -0.027)

    expect(estimated).toBeGreaterThan(real)
    expect(estimated).toBeLessThan(real * 1.1)
  })

  // The same, with the letter spacing of text-lg.
  it.each([
    ['Coordinador', 5.85],
    ['Bodeguero', 5.14],
    ['Administrativa', 6.59],
  ])('%s: fuera de la tarjeta, con las letras más separadas, también cabe', (title, real) => {
    const estimated = wordWidth(title)

    expect(estimated).toBeGreaterThan(real)
    expect(estimated).toBeLessThan(real * 1.1)
  })
})
