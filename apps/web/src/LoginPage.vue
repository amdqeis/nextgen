<script setup lang="ts">
import { ref } from 'vue'
import { motion } from 'motion-v'
import { ArrowRight, Eye, EyeOff } from 'lucide-vue-next'
import { useRoute, useRouter } from 'vue-router'
import { api, auth, errorText, refreshSession, write } from './api'
import LoadingStatus from './LoadingStatus.vue'

const route = useRoute()
const router = useRouter()
const username = ref('')
const password = ref('')
const visible = ref(false)
const pending = ref(false)
const error = ref('')

async function submit() {
  if (pending.value) return
  pending.value = true
  error.value = ''
  try {
    if (!auth.csrf) await refreshSession()
    await api(
      '/auth/login',
      write('POST', { username: username.value, password: password.value }),
    )
    await refreshSession()
    const next = route.query.next
    const safe =
      typeof next === 'string' &&
      next.startsWith('/') &&
      !next.startsWith('//') &&
      !next.includes('\\')
    await router.replace(safe ? next : '/')
  } catch (reason) {
    error.value = errorText(reason)
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <main class="portal">
    <div class="portal-brand"><span class="wordmark">PAAREDI</span></div>
    <div class="portal-grid">
      <section class="portal-intro" aria-labelledby="portal-title">
        <p class="eyebrow">Portal petugas RW dan kelurahan</p>
        <h1 id="portal-title">Pendataan anak<br />per wilayah.</h1>
        <p>
          Kelola data anak, pantau kelengkapan dokumen, dan susun rekap wilayah
          dalam satu tempat.
        </p>
      </section>
      <motion.section
        class="login-card"
        :initial="{ opacity: 0, y: 7 }"
        :animate="{ opacity: 1, y: 0 }"
        :transition="{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }"
        aria-labelledby="login-title"
      >
        <div class="login-copy">
          <h2 id="login-title">Masuk</h2>
          <p>Gunakan akun petugas Anda.</p>
        </div>
        <p v-if="route.query.expired" class="notice" role="status">
          Sesi berakhir. Silakan masuk kembali.
        </p>
        <p v-if="route.query.reset" role="status" class="notice">
          Password diperbarui. Silakan masuk.
        </p>
        <form class="stack" @submit.prevent="submit">
          <label
            >Username<input
              v-model="username"
              autocomplete="username"
              required
              maxlength="80"
          /></label>
          <label
            >Password
            <span class="password-field">
              <input
                v-model="password"
                :type="visible ? 'text' : 'password'"
                autocomplete="current-password"
                required
              />
              <button
                type="button"
                class="icon-button"
                :aria-label="
                  visible ? 'Sembunyikan password' : 'Tampilkan password'
                "
                :aria-pressed="visible"
                @click="visible = !visible"
              >
                <component :is="visible ? EyeOff : Eye" :size="18" />
              </button>
            </span>
          </label>
          <p v-if="error" class="error" role="alert">{{ error }}</p>
          <button class="primary login-submit" :disabled="pending">
            <span>{{ pending ? 'Memeriksa…' : 'Masuk' }}</span
            ><ArrowRight :size="18" aria-hidden="true" />
          </button>
          <LoadingStatus v-if="pending" label="Memeriksa akun" :inline="true" />
          <RouterLink class="reset-link" to="/forgot-password"
            >Lupa password?</RouterLink
          >
        </form>
      </motion.section>
    </div>
    <footer class="portal-footer">Sistem pendataan anak PAAREDI</footer>
  </main>
</template>
