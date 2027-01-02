import type { Role } from '@swipzen/shared/common'
import type { RouteLocationNormalized, RouteLocationRaw } from 'vue-router'
import { useToast } from '../composables/useToast'
import type { useAuthStore } from '../stores/auth'

export const LOGIN_PATH = '/ingresar'

const RESTORE_FAILED_MESSAGE = 'No pudimos recuperar tu sesión. Recarga la página para reintentar.'

const HOME_ROUTE: Record<Role, string> = {
  CANDIDATE: 'candidate.home',
  EMPLOYER: 'employer.home',
}

export function homeRoute(role: Role): RouteLocationRaw {
  return { name: HOME_ROUTE[role] }
}

// Only same-origin paths: "//host" and "/\host" are treated by browsers as external URLs.
export function safeRedirect(value: unknown): string | null {
  if (typeof value !== 'string') return null
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return null
  return value
}

export function createAuthGuard(auth: ReturnType<typeof useAuthStore>) {
  let restoreAttempted = false

  return async (to: RouteLocationNormalized): Promise<RouteLocationRaw | true> => {
    if (!restoreAttempted) {
      restoreAttempted = true
      if (!auth.isAuthenticated) {
        try {
          await auth.restore()
        } catch {
          // The cookie may still be valid, so the user must know that a reload can bring them back.
          if (to.meta.role) useToast().show(RESTORE_FAILED_MESSAGE, 'error')
        }
      }
    }

    const role = auth.isAuthenticated ? auth.role : null
    const requiredRole = to.meta.role

    if (requiredRole) {
      if (!role) return { path: LOGIN_PATH, query: { redirect: to.fullPath } }
      if (role !== requiredRole) return homeRoute(role)
    }

    if (to.meta.guestOnly && role) {
      // A reload that brings the session back goes on to what was asked for. This guard checks that
      // address too, and each redirect inside another is shorter, so it always ends.
      return safeRedirect(to.query.redirect) ?? homeRoute(role)
    }

    return true
  }
}
