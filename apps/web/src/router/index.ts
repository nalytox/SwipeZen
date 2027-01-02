import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { createAuthGuard, LOGIN_PATH } from './guards'
import { warnLoadFailures } from './loadFailure'
import { candidateRoutes } from './routes.candidate'
import { employerRoutes } from './routes.employer'
import { announceScreens } from './screenChange'

const authRoutes: RouteRecordRaw[] = [
  {
    path: '/',
    component: () => import('../layouts/AuthLayout.vue'),
    redirect: LOGIN_PATH,
    children: [
      {
        path: 'ingresar',
        name: 'auth.login',
        meta: { title: 'Ingresar', guestOnly: true },
        component: () => import('../features/auth/LoginView.vue'),
      },
      {
        path: 'registro',
        name: 'auth.register',
        meta: { title: 'Crear cuenta', guestOnly: true },
        component: () => import('../features/auth/RegisterView.vue'),
      },
      {
        path: 'recuperar',
        name: 'auth.recover',
        meta: { title: 'Recuperar contraseña' },
        // Not guestOnly: someone with a session must still be able to open the reset link.
        component: () => import('../features/auth/RecoverView.vue'),
      },
    ],
  },
]

// The demo deck exists only in development, to try the swipe without a session.
const devRoutes: RouteRecordRaw[] = import.meta.env.DEV
  ? [
      {
        path: '/demo/explorar',
        name: 'demo.deck',
        meta: { title: 'Demo' },
        component: () => import('../features/demo/SwipeDemoView.vue'),
      },
    ]
  : []

export const routes: RouteRecordRaw[] = [
  ...authRoutes,
  ...candidateRoutes,
  ...employerRoutes,
  ...devRoutes,
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

export const router = createRouter({
  history: createWebHistory(),
  routes,
  // With another query, as a filter leaves, it is still the same screen. Without any it is its entry
  // in the menu, pressed again to go back to the top.
  scrollBehavior: (to, from) =>
    to.path === from.path && to.fullPath !== from.fullPath && Object.keys(to.query).length > 0
      ? false
      : { top: 0 },
})

warnLoadFailures(router)
announceScreens(router)

let authGuard: ReturnType<typeof createAuthGuard> | null = null

// The store is created on the first navigation: Pinia is not installed yet when this module loads.
router.beforeEach((to) => {
  authGuard ??= createAuthGuard(useAuthStore())
  return authGuard(to)
})
