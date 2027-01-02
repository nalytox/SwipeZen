import { flushPromises } from '@vue/test-utils'
import type { AuthResponse } from '@swipzen/shared/common'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as authApi from '../../../src/api/auth'
import { ApiRequestError } from '../../../src/api/client'
import RegisterView from '../../../src/features/auth/RegisterView.vue'
import { mountView } from './mountView'

vi.mock('../../../src/api/auth')

beforeEach(() => {
  vi.clearAllMocks()
})

async function fillCredentials(path = '/registro') {
  const mounted = await mountView(RegisterView, path)
  await mounted.wrapper.find('input[type="email"]').setValue('emp@example.com')
  await mounted.wrapper.find('input[type="password"]').setValue('secreto123')
  return mounted
}

describe('RegisterView', () => {
  it('exige elegir un rol', async () => {
    const { wrapper } = await fillCredentials()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(authApi.register).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Elige si buscas empleo o talento.')
  })

  it('muestra el error de la contraseña del esquema', async () => {
    const { wrapper } = await mountView(RegisterView, '/registro')
    await wrapper.find('input[type="email"]').setValue('emp@example.com')
    await wrapper.find('input[type="password"]').setValue('corta')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('La contraseña debe tener al menos 8 caracteres.')
  })

  it('registra con el rol elegido y va a su inicio', async () => {
    const session: AuthResponse = {
      accessToken: 'access-1',
      user: {
        id: '7c1e1d6e-6f2b-4f53-9d3c-3f0f8f6f4a11',
        email: 'emp@example.com',
        role: 'EMPLOYER',
      },
    }
    vi.mocked(authApi.register).mockResolvedValueOnce(session)
    const { wrapper, router } = await fillCredentials()
    await wrapper.find('input[type="radio"][value="EMPLOYER"]').setValue(true)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(authApi.register).toHaveBeenCalledWith({
      email: 'emp@example.com',
      password: 'secreto123',
      role: 'EMPLOYER',
    })
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('employer.home'))
  })

  it('muestra el mensaje de la API si el correo ya existe', async () => {
    vi.mocked(authApi.register).mockRejectedValueOnce(
      new ApiRequestError(409, 'EMAIL_TAKEN', 'Ya existe una cuenta con ese correo.'),
    )
    const { wrapper } = await fillCredentials()
    await wrapper.find('input[type="radio"][value="CANDIDATE"]').setValue(true)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').text()).toContain('Ya existe una cuenta con ese correo.')
  })
})
