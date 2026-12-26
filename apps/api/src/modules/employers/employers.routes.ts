import { CompanyImageQuerySchema, EmployerProfileInputSchema } from '@swipzen/shared/employer'
import { Router } from 'express'
import { requireRole } from '../../middleware/auth'
import { upload } from '../../middleware/upload'
import { idParams, validate } from '../../middleware/validate'
import * as controller from './employers.controller'

export const employersRouter = Router()

// Cubre todo lo que cuelga de /me. Va antes de /:id, que es público y también calza con "me".
employersRouter.use('/me', requireRole('EMPLOYER'))
employersRouter.get('/me', controller.getOwnProfile)
employersRouter.put(
  '/me',
  validate({ body: EmployerProfileInputSchema }),
  controller.saveOwnProfile,
)
employersRouter.post('/me/logo', ...upload('LOGO'), controller.replaceLogo)
employersRouter.post(
  '/me/image',
  // Antes de upload, para no leer el archivo de un pedido malo.
  validate({ query: CompanyImageQuerySchema }),
  ...upload('COMPANY_IMAGE'),
  controller.replaceImage,
)
employersRouter.delete('/me/image', controller.removeImage)

employersRouter.get('/:id', validate({ params: idParams }), controller.getPublicProfile)
