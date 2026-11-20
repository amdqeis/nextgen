import { createApp } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'
import { auth } from './api'
import './style.css'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', alias: '/home', component: () => import('./LoginPage.vue') },
    { path: '/forgot-password', component: () => import('./ResetPage.vue') },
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
      component: () => import('./ReportsPage.vue'),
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
    { path: '/:pathMatch(.*)*', component: () => import('./NotFound.vue') },
  ],
  scrollBehavior: () => ({ top: 0 }),
})

router.beforeEach((to) => {
  const actor = auth.actor
  if (
    to.path === '/' ||
    to.path === '/home' ||
    to.path === '/forgot-password'
  ) {
    if (actor)
      return actor.must_change_password
        ? '/change-password'
        : actor.role === 'USER'
          ? '/account'
          : '/dashboard'
    return
  }
  if (!actor) return { path: '/', query: { next: to.path } }
  if (
    actor.must_change_password &&
    !['/change-password', '/account'].includes(to.path)
  )
    return '/change-password'
  if (to.meta.records && actor.role === 'USER') return '/account'
  if (Array.isArray(to.meta.roles) && !to.meta.roles.includes(actor.role))
    return '/account'
})
window.addEventListener(
  'paaredi:expired',
  () => void router.replace({ path: '/', query: { expired: '1' } }),
)
createApp(App).use(router).mount('#app')
