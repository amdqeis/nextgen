<script setup lang="ts">
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, auth, errorText, write } from './api'

const route = useRoute()
const router = useRouter()
const form = reactive({
  current_password: '',
  new_password: '',
  confirm_password: '',
})
const pending = ref(false)
const error = ref('')
async function submit() {
  if (pending.value) return
  pending.value = true
  error.value = ''
  try {
    await api('/auth/change-password', write('POST', form))
    auth.actor = null
    auth.csrf = ''
    await router.replace('/login')
  } catch (reason) {
    error.value = errorText(reason)
  } finally {
    pending.value = false
  }
}
</script>
<template>
  <section v-if="route.path === '/account'">
    <header class="page-heading">
      <div>
        <h1>Akun saya</h1>
        <p>
          {{
            auth.actor?.role === 'USER'
              ? 'Akun Anda sedang menunggu penugasan wilayah.'
              : 'Identitas dan akses akun petugas.'
          }}
        </p>
      </div>
    </header>
    <dl class="panel details">
      <div>
        <dt>Username</dt>
        <dd>{{ auth.actor?.username }}</dd>
      </div>
      <div>
        <dt>Email</dt>
        <dd>{{ auth.actor?.email || '—' }}</dd>
      </div>
      <div>
        <dt>Peran</dt>
        <dd>{{ auth.actor?.role }}</dd>
      </div>
    </dl>
    <RouterLink class="button primary" to="/change-password">Ganti password</RouterLink>
  </section>
  <section v-else>
    <header class="page-heading">
      <div>
        <h1>Ganti password</h1>
        <p v-if="auth.actor?.must_change_password">
          Ganti password sementara sebelum melanjutkan.
        </p>
      </div>
    </header>
    <form class="panel stack narrow" @submit.prevent="submit">
      <label
        >Password saat ini<input
          v-model="form.current_password"
          type="password"
          autocomplete="current-password"
          required
      /></label>
      <label
        >Password baru<input
          v-model="form.new_password"
          type="password"
          autocomplete="new-password"
          required
          minlength="12"
      /></label>
      <label
        >Ulangi password baru<input
          v-model="form.confirm_password"
          type="password"
          autocomplete="new-password"
          required
          minlength="12"
      /></label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button class="primary" :disabled="pending">
        {{ pending ? 'Menyimpan…' : 'Simpan password' }}
      </button>
    </form>
  </section>
</template>
