import type { RouteRecordRaw } from 'vue-router'

export const candidateRoutes: RouteRecordRaw[] = [
  {
    path: '/candidato',
    component: () => import('../layouts/CandidateLayout.vue'),
    meta: { role: 'CANDIDATE' },
    children: [
      {
        path: '',
        name: 'candidate.home',
        component: () => import('../features/candidate/deck/DeckView.vue'),
        meta: { nav: { label: 'Explorar', icon: 'explore', order: 0 } },
      },
      {
        path: 'ofertas/:id',
        name: 'candidate.offer',
        props: true,
        component: () => import('../features/candidate/deck/OfferDetailView.vue'),
        meta: { title: 'Detalle de la oferta', navParent: 'candidate.home' },
      },
      {
        path: 'ofertas/:id/postular',
        name: 'candidate.apply',
        props: true,
        component: () => import('../features/candidate/applications/ApplyView.vue'),
        meta: { title: 'Postular', navParent: 'candidate.home' },
      },
      {
        path: 'por-completar',
        name: 'candidate.pending',
        component: () => import('../features/candidate/pending/PendingView.vue'),
        meta: { nav: { label: 'Por completar', icon: 'pending', order: 1 } },
      },
      {
        path: 'postulaciones',
        name: 'candidate.applications',
        component: () => import('../features/candidate/applications/ApplicationsView.vue'),
        meta: { nav: { label: 'Postulaciones', icon: 'applications', order: 2 } },
      },
      {
        path: 'matches',
        name: 'candidate.matches',
        component: () => import('../features/candidate/matches/MatchesView.vue'),
        meta: { nav: { label: 'Matches', icon: 'matches', order: 3 } },
      },
      {
        path: 'perfil',
        name: 'candidate.profile',
        component: () => import('../features/candidate/profile/ProfileView.vue'),
        meta: { nav: { label: 'Perfil', icon: 'profile', order: 4 } },
      },
    ],
  },
  // Without the layout, because it takes the whole screen.
  {
    path: '/candidato/matches/:id',
    name: 'candidate.match',
    props: true,
    component: () => import('../features/candidate/matches/MatchCreatedView.vue'),
    meta: { title: 'Match', role: 'CANDIDATE', navParent: 'candidate.matches' },
  },
]
