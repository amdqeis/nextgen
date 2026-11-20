<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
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

const router = useRouter()
const route = useRoute()
const booting = ref(true)
const bootError = ref('')
const signingOut = ref(false)
const menu = ref<HTMLDialogElement>()
const actionError = ref('')
const collapsed = ref(localStorage.getItem('paaredi:rail') === 'compact')
const main = ref<HTMLElement>()
const bootPath = window.location.pathname + window.location.search
const links = computed(() => {
  const actor = auth.actor
  const items = []
  if (actor && actor.role !== 'USER' && !actor.must_change_password) {
    items.push(
      { path: '/dashboard', label: 'Ringkasan', icon: LayoutDashboard },
      { path: '/data-anak', label: 'Data anak', icon: ClipboardList },
      { path: '/kelompok-usia', label: 'Rekap', icon: BarChart3 },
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
watch(collapsed, (value) =>
  localStorage.setItem('paaredi:rail', value ? 'compact' : 'expanded'),
)
watch(
  () => route.path,
  () => {
    actionError.value = ''
    void nextTick(() => main.value?.focus())
  },
)
async function start() {
  booting.value = true
  bootError.value = ''
  try {
    await refreshSession()
    await router.isReady()
    await router.replace(bootPath)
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
    <main v-if="booting || bootError" class="boot">
      <p v-if="booting" role="status">Memuat PAAREDI…</p>
      <div v-else role="alert">
        <p>{{ bootError }}</p>
        <button @click="start">Coba lagi</button>
      </div>
    </main>
    <RouterView v-else-if="!auth.actor" />
    <div v-else class="shell" :class="{ collapsed }">
      <a href="#workspace" class="skip">Lewati ke konten</a>
      <aside class="rail">
        <div class="rail-heading">
          <span v-if="!collapsed" class="wordmark">PAAREDI</span>
          <button
            class="icon-button rail-toggle"
            :aria-label="collapsed ? 'Perluas navigasi' : 'Ringkas navigasi'"
            @click="collapsed = !collapsed"
          >
            <component
              :is="collapsed ? PanelLeftOpen : PanelLeftClose"
              :size="20"
            />
          </button>
        </div>
        <nav aria-label="Navigasi utama">
          <RouterLink
            v-for="item in links"
            :key="item.path"
            :to="item.path"
            :aria-label="item.label"
            :title="item.label"
          >
            <component :is="item.icon" :size="20" aria-hidden="true" /><span>{{
              item.label
            }}</span>
          </RouterLink>
        </nav>
        <button
          class="logout"
          aria-label="Keluar"
          :disabled="signingOut"
          @click="logout"
        >
          <LogOut :size="20" /><span>{{
            signingOut ? 'Keluar…' : 'Keluar'
          }}</span>
        </button>
      </aside>
      <nav class="mobile-dock" aria-label="Navigasi seluler">
        <RouterLink
          v-for="item in links.slice(0, 3)"
          :key="item.path"
          :to="item.path"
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
      <dialog ref="menu" class="mobile-menu" aria-labelledby="navigation-title">
        <div class="dialog-heading">
          <h2 id="navigation-title">Menu PAAREDI</h2>
          <form method="dialog"><button>Tutup</button></form>
        </div>
        <nav aria-label="Menu seluler">
          <RouterLink
            v-for="item in links"
            :key="item.path"
            :to="item.path"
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
      <main id="workspace" ref="main" class="workspace" tabindex="-1">
        <p v-if="actionError" class="error" role="alert">{{ actionError }}</p>
        <RouterView v-slot="{ Component }"
          ><component :is="Component" :key="route.path"
        /></RouterView>
      </main>
    </div>
  </MotionConfig>
</template>
