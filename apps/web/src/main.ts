import { createApp } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'
import { auth } from './api'
import { canAccessRoute, signedInHome } from './auth-routes'
import './style.css'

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
      component: () => import('./ChildForm.vue'),
      meta: { records: true },
    },
    {
      path: '/data-anak/:id(\\d+)',
      component: () => import('./ChildForm.vue'),
      meta: { records: true },
    },
    {
      path: '/data-anak/:id(\\d+)/edit',
      component: () => import('./ChildForm.vue'),
      meta: { records: true },
    },
    {
      path: '/kelompok-usia',
      component: () => import('./ReportsPage.vue'),
      meta: { records: true },
    },
    {
      path: '/data-kb',
      component: () => import('./ReportsPage.vue'),
      meta: { records: true },
    },
    {
      path: '/grafik',
      component: () => import('./ReportsPage.vue'),
      meta: { records: true },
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
  scrollBehavior: (to, from) => to.path === from.path ? false : { top: 0 },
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
  if (!failure) document.title = typeof to.meta.title === 'string' ? to.meta.title : 'PAAREDI'
})

window.addEventListener(
  'paaredi:expired',
  () => void router.replace({ path: '/login', query: { expired: '1' } }),
)
createApp(App).use(router).mount('#app')
