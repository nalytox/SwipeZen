import { afterEach, describe, expect, it, vi } from 'vitest'
import { removeCompanyImage } from '../../../src/api/employer/profile'

const PROFILE = {
  id: '2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69',
  companyName: 'Panadería Tres Hornos',
  description: null,
  city: null,
  country: null,
  website: null,
  logoFileId: null,
  imageFileId: null,
  imageShape: null,
  contactEmail: 'personas@treshornos.example',
  phone: null,
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('API del perfil de la empresa', () => {
  it('quitar la imagen es un DELETE que responde el perfil sin ella', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json(PROFILE))
    vi.stubGlobal('fetch', fetchMock)

    expect(await removeCompanyImage()).toEqual(PROFILE)

    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/\/api\/v1\/employers\/me\/image$/),
      expect.objectContaining({ method: 'DELETE' }),
    )
  })
})
