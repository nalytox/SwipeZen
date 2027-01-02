import { expect, it } from 'vitest'
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import { router } from '../../src/router'

const scrollFrom = (from: string, to: string) =>
  router.options.scrollBehavior!(
    router.resolve(to) as RouteLocationNormalizedLoaded,
    router.resolve(from) as RouteLocationNormalizedLoaded,
    null,
  )

it('otra pantalla parte desde arriba', () => {
  expect(scrollFrom('/candidato', '/candidato/perfil')).toEqual({ top: 0 })
  expect(scrollFrom('/candidato/ofertas/1', '/candidato/ofertas/2')).toEqual({ top: 0 })
})

it('si solo cambia la consulta, la página se queda donde está', () => {
  expect(scrollFrom('/candidato?filtros=1', '/candidato?filtros=1&modalidad=remoto')).toBe(false)
})

it('pulsar en el menú la entrada en la que ya se está vuelve arriba, también con un filtro', () => {
  expect(scrollFrom('/empresa/matches', '/empresa/matches')).toEqual({ top: 0 })
  expect(scrollFrom('/empresa?estado=pausadas', '/empresa')).toEqual({ top: 0 })
})
