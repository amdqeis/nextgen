<script setup lang="ts">
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api, auth, errorText, refreshSession, write } from './api'
import LoadingStatus from './LoadingStatus.vue'

const router = useRouter()
const email = ref('')
const challenge = ref('')
const form = reactive({ otp: '', new_password: '', confirm_password: '' })
const pending = ref(false)
const error = ref('')
async function request() {
  pending.value = true
  error.value = ''
  try {
    if (!auth.csrf) await refreshSession()
    const { data } = await api<{ data: { challenge_id: string } }>(
      '/auth/password-reset/request',
      write('POST', { email: email.value }),
    )
    challenge.value = data.challenge_id
    form.otp = ''
  } catch (reason) {
    error.value = errorText(reason)
  } finally {
    pending.value = false
  }
}
async function confirm() {
  pending.value = true
  error.value = ''
  try {
    await api(
      '/auth/password-reset/confirm',
      write('POST', { challenge_id: challenge.value, ...form }),
    )
    await router.replace({ path: '/', query: { reset: '1' } })
  } catch (reason) {
    error.value = errorText(reason)
  } finally {
    pending.value = false
  }
}
</script>
<template>
  <main class="reset-page">
    <RouterLink class="wordmark back-link" to="/">PAAREDI</RouterLink>
    <section class="panel narrow stack">
      <h1>Reset password</h1>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <form v-if="!challenge" class="stack" @submit.prevent="request">
        <label
          >Email akun<input
            v-model="email"
            type="email"
            autocomplete="email"
            required
            maxlength="50"
        /></label>
        <button class="primary" :disabled="pending">Minta kode reset</button>
      </form>
      <form v-else class="stack" @submit.prevent="confirm">
        <p>
          Jika akun memenuhi syarat, kode reset akan dikirim. Periksa kotak
          masuk Anda.
        </p>
        <label
          >Kode enam digit<input
            v-model="form.otp"
            inputmode="numeric"
            autocomplete="one-time-code"
            pattern="[0-9]{6}"
            maxlength="6"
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
          >Konfirmasi password<input
            v-model="form.confirm_password"
            type="password"
            autocomplete="new-password"
            required
            minlength="12"
        /></label>
        <div class="actions">
          <button class="primary" :disabled="pending">Ganti password</button
          ><button type="button" :disabled="pending" @click="request">
            Minta kode baru
          </button>
        </div>
      </form>
      <LoadingStatus
        v-if="pending"
        label="Memproses reset password"
        :inline="true"
      />
      <RouterLink to="/">Kembali ke halaman masuk</RouterLink>
    </section>
  </main>
</template>
