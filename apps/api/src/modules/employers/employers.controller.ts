import type { EmployerPublic } from '@swipzen/shared/common'
import type {
  CompanyImageQuery,
  EmployerProfile,
  EmployerProfileInput,
} from '@swipzen/shared/employer'
import type { Request, Response } from 'express'
import { currentUser } from '../../middleware/auth'
import * as employersService from './employers.service'

export async function getOwnProfile(req: Request, res: Response<EmployerProfile>) {
  res.json(await employersService.getOwnProfile(currentUser(req).id))
}

export async function saveOwnProfile(req: Request, res: Response<EmployerProfile>) {
  const input: EmployerProfileInput = req.body
  res.json(await employersService.saveOwnProfile(currentUser(req).id, input))
}

export async function replaceLogo(req: Request, res: Response<EmployerProfile>) {
  // upload(kind) no deja pasar una petición sin archivo.
  res.json(await employersService.replaceLogo(currentUser(req).id, req.file!))
}

export async function replaceImage(req: Request, res: Response<EmployerProfile>) {
  const { shape }: CompanyImageQuery = res.locals.query
  res.json(await employersService.replaceImage(currentUser(req).id, req.file!, shape))
}

export async function removeImage(req: Request, res: Response<EmployerProfile>) {
  res.json(await employersService.removeImage(currentUser(req).id))
}

export async function getPublicProfile(
  req: Request<{ id: string }>,
  res: Response<EmployerPublic>,
) {
  res.json(await employersService.getPublicProfile(req.params.id))
}
