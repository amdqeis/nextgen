<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import {
  Archive,
  BarChart3,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Shield,
  UserRound,
} from 'lucide-vue-next'
import { MotionConfig } from 'motion-v'
import { api, auth, errorText, refreshSession, write } from './api'
import { signedInHome } from './auth-routes'
import './admin-ui.css'

const router = useRouter()
const route = useRoute()
const booting = ref(true)
const bootError = ref('')
const signingOut = ref(false)
const menu = ref<HTMLDialogElement>()
const dock = ref<HTMLElement>()
const actionError = ref('')
const isDashboard = computed(() => route.path === '/dashboard')
const isPublicEntry = computed(() => Boolean(route.meta.public))
const isResetRoute = computed(() => route.name === 'password-reset')
const publicEntryProps = computed(() =>
  route.name === 'login' || isResetRoute.value
    ? { sessionPending: booting.value, sessionError: bootError.value }
    : {},
)
const RAIL_STORAGE_KEY = 'paaredi:rail'
function readRailPreference(): boolean {
  try {
    return localStorage.getItem(RAIL_STORAGE_KEY) === 'compact'
  } catch {
    return false
  }
}
const collapsed = ref(readRailPreference())
function toggleRail() {
  collapsed.value = !collapsed.value
  activeTooltip.value = ''
  try {
    localStorage.setItem(RAIL_STORAGE_KEY, collapsed.value ? 'compact' : 'expanded')
  } catch {
    // Ignore storage write errors in restricted contexts.
  }
}

const activeTooltip = ref('')
let tooltipTimer: ReturnType<typeof setTimeout> | undefined
let warmTimer: ReturnType<typeof setTimeout> | undefined
let tooltipWarm = false

function clearTooltipTimers() {
  if (tooltipTimer) {
    clearTimeout(tooltipTimer)
    tooltipTimer = undefined
  }
  if (warmTimer) {
    clearTimeout(warmTimer)
    warmTimer = undefined
  }
}

function showRailTooltip(key: string, immediate = false) {
  if (!collapsed.value) return
  if (tooltipTimer) {
    clearTimeout(tooltipTimer)
    tooltipTimer = undefined
  }
  if (warmTimer) {
    clearTimeout(warmTimer)
    warmTimer = undefined
  }
  if (immediate || tooltipWarm) {
    tooltipWarm = true
    activeTooltip.value = key
    return
  }
  tooltipTimer = setTimeout(() => {
    tooltipWarm = true
    activeTooltip.value = key
  }, 380)
}

function hideRailTooltip() {
  if (tooltipTimer) {
    clearTimeout(tooltipTimer)
    tooltipTimer = undefined
  }
  activeTooltip.value = ''
  if (warmTimer) clearTimeout(warmTimer)
  warmTimer = setTimeout(() => {
    tooltipWarm = false
  }, 1200)
}

onUnmounted(clearTooltipTimers)

const main = ref<HTMLElement>()
const bootPath = window.location.pathname + window.location.search + window.location.hash
const REPORT_PATHS = new Set(['/rekap', '/kelompok-usia', '/data-kb', '/grafik'])
const isReportsRoute = computed(() => REPORT_PATHS.has(route.path))
const links = computed(() => {
  const actor = auth.actor
  const items = []
  if (actor && actor.role !== 'USER' && !actor.must_change_password) {
    items.push(
      { path: '/dashboard', label: 'Ringkasan', icon: LayoutDashboard },
      { path: '/data-anak', label: 'Data anak', icon: ClipboardList },
      { path: '/rekap', label: 'Rekap', icon: BarChart3 },
    )
    if (['ADMIN', 'SUPERADMIN'].includes(actor.role))
      items.push({
        path: '/user-management',
        label: 'Akun petugas',
        icon: Shield,
      })
  }
  if (actor?.role === 'SUPERADMIN' && !actor.must_change_password)
    items.push({ path: '/backup', label: 'Backup', icon: Archive })
  items.push({ path: '/account', label: 'Akun saya', icon: UserRound })
  return items
})
function isNavItemActive(path: string) {
  if (path === '/rekap') return isReportsRoute.value
  if (path === '/data-anak') return route.path.startsWith('/data-anak')
  return false
}
function navigationTarget(path: string) {
  const { reference_date, rw } = route.query
  if (path === '/dashboard' || path === '/rekap')
    return { path, query: { reference_date, rw } }
  if (path === '/data-anak') return { path, query: { rw } }
  return path
}
function onMenuBackdropClick(event: MouseEvent) {
  if (event.target === menu.value) menu.value?.close()
}

function keepFocusAboveDock(event: FocusEvent) {
  const target = event.target
  if (!(target instanceof HTMLElement) || target === main.value || !dock.value?.offsetHeight) return

  requestAnimationFrame(() => {
    if (document.activeElement !== target || !dock.value?.offsetHeight) return
    const bottom = target.getBoundingClientRect().bottom
    const space = dock.value.getBoundingClientRect().top - bottom
    if (space < 8) window.scrollBy({ top: 8 - space, behavior: 'instant' })
  })
}

watch(
  () => Boolean(auth.actor || auth.csrf),
  (ready) => {
    if (ready) bootError.value = ''
  },
)
watch(
  () => route.path,
  () => {
    actionError.value = ''
    void nextTick(() => main.value?.focus({ preventScroll: true }))
  },
)
async function start() {
  booting.value = true
  bootError.value = ''
  try {
    await refreshSession()
    await router.isReady()
    const actor = auth.actor
    const current = router.currentRoute.value
    if (!actor || !current.meta.public) return

    const resumeBootTarget =
      current.name === 'login' &&
      current.query.next === bootPath &&
      !router.resolve(bootPath).meta.public
    await router.replace(resumeBootTarget ? bootPath : signedInHome(actor))
  } catch (error) {
    bootError.value = errorText(error)
  } finally {
    booting.value = false
  }
}
async function logout() {
  signingOut.value = true
  actionError.value = ''
  try {
    await api('/auth/logout', write('POST'))
    auth.actor = null
    auth.csrf = ''
    await router.replace('/')
  } catch (error) {
    actionError.value = errorText(error)
  } finally {
    signingOut.value = false
  }
}
async function logoutFromMenu() {
  menu.value?.close()
  await logout()
}
void start()
</script>

<template>
  <MotionConfig reduced-motion="user">
    <main v-if="(booting || bootError) && !isPublicEntry" class="boot">
      <p v-if="booting" role="status">Memuat PAAREDI…</p>
      <div v-else role="alert">
        <p>{{ bootError }}</p>
        <button @click="start">Coba lagi</button>
      </div>
    </main>
    <RouterView v-else-if="isPublicEntry || !auth.actor" v-slot="{ Component }">
      <component
        :is="Component"
        v-bind="publicEntryProps"
        v-on="isResetRoute ? { 'retry-session': start } : {}"
      />
    </RouterView>
    <div v-else class="shell" :class="{ collapsed, 'dashboard-shell': isDashboard }">
      <a href="#workspace" class="skip">Lewati ke konten</a>
      <aside class="rail">
        <div class="rail-heading">
          <span class="wordmark" :aria-hidden="collapsed">PAAREDI</span>
          <button
            class="icon-button rail-toggle"
            :aria-label="collapsed ? 'Perluas navigasi' : 'Ringkas navigasi'"
            :aria-expanded="!collapsed"
            aria-controls="primary-nav"
            :title="collapsed ? 'Perluas navigasi' : 'Ringkas navigasi'"
            @click="toggleRail"
          >
            <component
              :is="collapsed ? PanelLeftOpen : PanelLeftClose"
              :size="20"
            />
          </button>
        </div>
        <nav id="primary-nav" aria-label="Navigasi utama">
          <RouterLink
            v-for="item in links"
            :key="item.path"
            :to="navigationTarget(item.path)"
            :class="{ 'router-link-active': isNavItemActive(item.path) }"
            :aria-label="item.label"
            @pointerenter="showRailTooltip(item.path)"
            @pointerleave="hideRailTooltip"
            @focus="showRailTooltip(item.path, true)"
            @blur="hideRailTooltip"
          >
            <component :is="item.icon" :size="20" aria-hidden="true" /><span
              class="rail-label"
              :aria-hidden="collapsed"
              >{{ item.label }}</span
            >
            <span
              v-if="collapsed && activeTooltip === item.path"
              class="rail-tooltip"
              data-open="true"
              role="tooltip"
              >{{ item.label }}</span
            >
          </RouterLink>
        </nav>
        <button
          class="logout"
          aria-label="Keluar"
          :disabled="signingOut"
          @pointerenter="showRailTooltip('logout')"
          @pointerleave="hideRailTooltip"
          @focus="showRailTooltip('logout', true)"
          @blur="hideRailTooltip"
          @click="logout"
        >
          <LogOut :size="20" aria-hidden="true" /><span
            class="rail-label"
            :aria-hidden="collapsed"
            >{{ signingOut ? 'Keluar…' : 'Keluar' }}</span
          >
          <span
            v-if="collapsed && activeTooltip === 'logout'"
            class="rail-tooltip"
            data-open="true"
            role="tooltip"
            >Keluar</span
          >
        </button>
      </aside>
      <nav ref="dock" class="mobile-dock" aria-label="Navigasi seluler">
        <RouterLink
          v-for="item in links.slice(0, 3)"
          :key="item.path"
          :to="navigationTarget(item.path)"
          :class="{ 'router-link-active': isNavItemActive(item.path) }"
          :aria-label="item.label"
        >
          <component :is="item.icon" :size="20" aria-hidden="true" /><span>{{
            item.label
          }}</span>
        </RouterLink>
        <button aria-haspopup="dialog" @click="menu?.showModal()">
          <Menu :size="20" aria-hidden="true" />Menu
        </button>
      </nav>
      <dialog
        ref="menu"
        class="mobile-menu"
        aria-labelledby="navigation-title"
        @click="onMenuBackdropClick"
      >
        <div class="dialog-heading">
          <h2 id="navigation-title">Menu PAAREDI</h2>
          <form method="dialog"><button>Tutup</button></form>
        </div>
        <nav aria-label="Menu seluler">
          <RouterLink
            v-for="item in links"
            :key="item.path"
            :to="navigationTarget(item.path)"
            @click="menu?.close()"
            >{{ item.label }}</RouterLink
          >
        </nav>
        <button
          :disabled="signingOut"
          @click="logoutFromMenu"
        >
          Keluar
        </button>
      </dialog>
      <main
        id="workspace"
        ref="main"
        class="workspace"
        tabindex="-1"
        @focusin="keepFocusAboveDock"
      >
        <p v-if="actionError" class="error" role="alert">{{ actionError }}</p>
        <RouterView v-slot="{ Component }"
          ><component :is="Component" :key="route.path"
        /></RouterView>
      </main>
    </div>
  </MotionConfig>
</template>
