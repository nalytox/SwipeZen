import { randomUUID } from 'node:crypto'
import type { ApplicationStatus, FileKind } from '../../src/generated/prisma/client'
import { testPrisma } from './db'

async function createUser(role: 'CANDIDATE' | 'EMPLOYER') {
  return testPrisma.user.create({
    data: { email: `${randomUUID()}@test.local`, passwordHash: 'hash', role },
  })
}

export async function createFile(ownerUserId: string, kind: FileKind) {
  return testPrisma.file.create({
    data: {
      ownerUserId,
      kind,
      storageKey: randomUUID(),
      mime: 'application/pdf',
      size: 1024,
      originalName: 'cv.pdf',
    },
  })
}

export async function createCandidate() {
  const user = await createUser('CANDIDATE')
  return testPrisma.candidateProfile.create({
    data: { userId: user.id, firstName: 'Ana', lastName: 'Pérez' },
  })
}

export async function createEmployer() {
  const user = await createUser('EMPLOYER')
  return testPrisma.employerProfile.create({
    data: { userId: user.id, companyName: 'Acme' },
  })
}

export async function createJobOffer(employerId: string) {
  return testPrisma.jobOffer.create({
    data: {
      employerId,
      title: 'Desarrollador',
      companyName: 'Acme',
      location: 'Santiago',
      modality: 'REMOTE',
      contractType: 'Indefinido',
      category: 'Tecnología y datos',
      summary: 'Resumen',
      sectionExperience: 'Experiencia',
      sectionProfile: 'Perfil',
      sectionResponsibilities: 'Responsabilidades',
      status: 'ACTIVE',
      publishedAt: new Date(),
    },
  })
}

export async function createResume(candidateId: string, { isCurrent }: { isCurrent: boolean }) {
  const candidate = await testPrisma.candidateProfile.findUniqueOrThrow({
    where: { id: candidateId },
  })
  const file = await createFile(candidate.userId, 'CV')
  return testPrisma.resume.create({ data: { candidateId, fileId: file.id, isCurrent } })
}

export async function createApplication(input: {
  candidateId: string
  jobOfferId: string
  resumeId: string
  status: ApplicationStatus
}) {
  return testPrisma.application.create({ data: input })
}

// Las imágenes son reales, de 2 por 1 píxeles: la API las abre para quitarles los metadatos.
const FILES = {
  pdf: 'JVBERi0xLjQK',
  jpeg:
    '/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/' +
    '2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAB' +
    'AAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAA' +
    'AAAABQf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCMAMps/9k=',
  png:
    'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAD0lEQVQImWNgaGhgaGgAAAYH' +
    'AgGLnR/lAAAAAElFTkSuQmCC',
  webp: 'UklGRjgAAABXRUJQVlA4ICwAAACQAQCdASoCAAEAAUAmJaACdLoAA5gA/vBTH+j64RZGX/7Gb/56P/z0f6hgAA==',
}

// Lo que sobra hasta size son ceros después del final: no estorban para abrir el archivo.
export function sampleFile(type: keyof typeof FILES, size = 0): Buffer {
  const content = Buffer.from(FILES[type], 'base64')
  return Buffer.concat([content, Buffer.alloc(Math.max(0, size - content.length))])
}
