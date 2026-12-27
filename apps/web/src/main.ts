import { createApp } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'
import { auth } from './api'
import { canAccessRoute, signedInHome } from './auth-routes'
import { buildChildPanelQuery } from './child-editor'
import { applyRouteSeo } from './seo'
import './style.css'
import './admin-type.css'

const DEFAULT_DESCRIPTION =
  'Platform pendataan anak dan remaja, kelengkapan dokumen kependudukan (Akta Kelahiran, KIA, KTP), serta rekapitulasi RW 01–12 Kelurahan Cipamokolan.'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      alias: '/home',
      name: 'landing',
      meta: { public: true },
      component: () => import('./LandingPage.vue'),
    },
    {
      path: '/login',
      name: 'login',
      meta: { public: true, title: 'Masuk | PAAREDI' },
      component: () => import('./LoginPage.vue'),
    },
    {
      path: '/forgot-password',
      alias: '/forgot-password/verify',
      name: 'password-reset',
      meta: { public: true, title: 'Reset password | PAAREDI' },
      component: () => import('./ResetPage.vue'),
    },
    {
      path: '/backup',
      component: () => import('./BackupPage.vue'),
      meta: { roles: ['SUPERADMIN'] },
    },
    {
      path: '/audit-log',
      component: () => import('./AuditPage.vue'),
      meta: { roles: ['SUPERADMIN'] },
    },
    { path: '/account', component: () => import('./AccountPage.vue') },
    { path: '/change-password', component: () => import('./AccountPage.vue') },
    {
      path: '/dashboard',
      component: () => import('./DashboardPage.vue'),
      meta: { records: true },
    },
    {
      path: '/data-anak',
      component: () => import('./ChildrenPage.vue'),
      meta: { records: true },
    },
    {
      path: '/data-anak/baru',
      component: () => import('./ChildrenPage.vue'),
      meta: { records: true },
      beforeEnter: (to) => ({
        path: '/data-anak',
        query: buildChildPanelQuery(to.query, { mode: 'add' }),
        replace: true,
      }),
    },
    {
      path: '/data-anak/:id(\\d+)',
      component: () => import('./ChildrenPage.vue'),
      meta: { records: true },
      beforeEnter: (to) => ({
        path: '/data-anak',
        query: buildChildPanelQuery(to.query, {
          mode: 'detail',
          id: Number(to.params.id),
        }),
        replace: true,
      }),
    },
    {
      path: '/data-anak/:id(\\d+)/edit',
      component: () => import('./ChildrenPage.vue'),
      meta: { records: true },
      beforeEnter: (to) => ({
        path: '/data-anak',
        query: buildChildPanelQuery(to.query, {
          mode: 'edit',
          id: Number(to.params.id),
        }),
        replace: true,
      }),
    },
    {
      path: '/rekap',
      component: () => import('./ReportsPage.vue'),
      meta: { records: true },
    },
    {
      path: '/kelompok-usia',
      component: () => import('./ReportsPage.vue'),
      meta: { records: true },
      beforeEnter: (to) => ({
        path: '/rekap',
        query: to.query,
        hash: '#kelompok-usia',
        replace: true,
      }),
    },
    {
      path: '/data-kb',
      component: () => import('./ReportsPage.vue'),
      meta: { records: true },
      beforeEnter: (to) => ({
        path: '/rekap',
        query: to.query,
        hash: '#data-kb',
        replace: true,
      }),
    },
    {
      path: '/grafik',
      component: () => import('./ReportsPage.vue'),
      meta: { records: true },
      beforeEnter: (to) => ({
        path: '/rekap',
        query: to.query,
        hash: '#grafik',
        replace: true,
      }),
    },
    {
      path: '/user-management',
      component: () => import('./UsersPage.vue'),
      meta: { roles: ['ADMIN', 'SUPERADMIN'] },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('./NotFound.vue'),
    },
  ],
  scrollBehavior(to, from, savedPosition) {
    if (to.path === from.path && to.hash === from.hash) return false
    if (savedPosition) return savedPosition
    if (to.path === '/rekap' && to.hash && document.getElementById(to.hash.slice(1))) {
      return { el: to.hash, top: 16 }
    }
    return { top: 0 }
  },
})

router.beforeEach((to) => {
  const actor = auth.actor
  if (to.meta.public) {
    if (actor) return signedInHome(actor)
    if (
      to.name === 'landing' &&
      ['next', 'expired', 'reset'].some((key) => key in to.query)
    ) {
      return { path: '/login', query: to.query, replace: true }
    }
    return
  }
  if (!actor) return { path: '/login', query: { next: to.fullPath } }
  if (
    actor.must_change_password &&
    !['/change-password', '/account'].includes(to.path)
  )
    return '/change-password'
  if (!canAccessRoute(actor, to.meta)) return '/account'
})
router.afterEach((to, _from, failure) => {
  if (failure) return
  if (to.name === 'landing') {
    applyRouteSeo({
      title: 'PAAREDI — Pendataan Anak dan Remaja Kelurahan Cipamokolan',
      description: DEFAULT_DESCRIPTION,
      canonicalPath: '/',
      robots: 'index, follow',
    })
    return
  }
  const title = typeof to.meta.title === 'string' ? to.meta.title : 'PAAREDI'
  const isAuthPage = to.name === 'login' || to.name === 'password-reset'
  applyRouteSeo({
    title,
    description: DEFAULT_DESCRIPTION,
    canonicalPath: to.path,
    robots: isAuthPage ? 'noindex, follow' : 'noindex, nofollow',
  })
})

window.addEventListener(
  'paaredi:expired',
  () => void router.replace({ path: '/login', query: { expired: '1' } }),
)
createApp(App).use(router).mount('#app')
