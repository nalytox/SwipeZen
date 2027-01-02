import type { RouteRecordRaw } from 'vue-router'

export const employerRoutes: RouteRecordRaw[] = [
  {
    path: '/empresa',
    component: () => import('../layouts/EmployerLayout.vue'),
    meta: { role: 'EMPLOYER' },
    children: [
      {
        path: '',
        name: 'employer.home',
        component: () => import('../features/employer/jobs/JobsPanelView.vue'),
        meta: { nav: { label: 'Ofertas', icon: 'jobs', order: 0 } },
      },
      {
        path: 'ofertas/nueva',
        name: 'employer.job.new',
        component: () => import('../features/employer/jobs/JobFormView.vue'),
        meta: { title: 'Nueva oferta', navParent: 'employer.home' },
      },
      {
        path: 'ofertas/:id/editar',
        name: 'employer.job.edit',
        component: () => import('../features/employer/jobs/JobFormView.vue'),
        props: true,
        meta: { title: 'Editar oferta', navParent: 'employer.home' },
      },
      {
        path: 'ofertas/:id/postulantes',
        name: 'employer.applicants',
        component: () => import('../features/employer/applications/ApplicantsDeckView.vue'),
        props: true,
        meta: { title: 'Postulantes', navParent: 'employer.home' },
      },
      {
        path: 'postulaciones/:id',
        name: 'employer.application',
        component: () => import('../features/employer/applications/ApplicationDetailView.vue'),
        props: true,
        meta: { title: 'Postulación', navParent: 'employer.home' },
      },
      {
        path: 'matches',
        name: 'employer.matches',
        component: () => import('../features/employer/matches/MatchesView.vue'),
        meta: { nav: { label: 'Matches', icon: 'matches', order: 1 } },
      },
      {
        path: 'matches/por-confirmar',
        name: 'employer.toConfirm',
        component: () => import('../features/employer/matches/ToConfirmView.vue'),
        meta: { title: 'Por confirmar', navParent: 'employer.matches' },
      },
      {
        path: 'perfil',
        name: 'employer.profile',
        component: () => import('../features/employer/profile/CompanyProfileView.vue'),
        meta: { nav: { label: 'Perfil', icon: 'profile', order: 2 } },
      },
    ],
  },
]
