<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, reactive, ref } from 'vue'
import {
  ArrowRight,
  CircleAlert,
  Eye,
  EyeOff,
  LoaderCircle,
  RefreshCw,
} from 'lucide-vue-next'
import { onBeforeRouteLeave, useRouter } from 'vue-router'
import { api, auth, errorText, refreshSession, write } from './api'
import PublicHeader from './PublicHeader.vue'
import community from './assets/paaredi-community.svg'

const props = defineProps<{ sessionPending?: boolean; sessionError?: string }>()
const emit = defineEmits<{ 'retry-session': [] }>()

const router = useRouter()
const email = ref('')
const challenge = ref('')
const form = reactive({ otp: '', new_password: '', confirm_password: '' })
const heading = ref<HTMLHeadingElement>()
const emailInput = ref<HTMLInputElement>()
const otpInput = ref<HTMLInputElement>()
const newPasswordInput = ref<HTMLInputElement>()
const confirmPasswordInput = ref<HTMLInputElement>()
const pending = ref<'request' | 'confirm' | null>(null)
const status = ref('')
const resendNote = ref(false)
const error = ref('')
const errorAlert = ref<HTMLElement>()
const showNewPassword = ref(false)
const showConfirmPassword = ref(false)
const invalid = reactive({
  email: '',
  otp: '',
  new_password: '',
  confirm_password: '',
})
const shakes = new WeakMap<HTMLElement, Animation>()
const sessionRead = new AbortController()
let active = true

onMounted(() => heading.value?.focus({ preventScroll: true }))

function leaveRecovery() {
  active = false
  sessionRead.abort()
}

onBeforeRouteLeave(leaveRecovery)
onUnmounted(leaveRecovery)

function shakeField(input: HTMLInputElement | undefined) {
  const field = input?.parentElement
  if (!field?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  shakes.get(field)?.cancel()
  const shake = field.animate(
    [0, -5, 4, -3, 2, 0].map((offset) => ({ transform: `translateX(${offset}px)` })),
    { duration: 360, easing: 'ease-out' },
  )
  shakes.set(field, shake)
}

function retrySession() {
  if (pending.value || props.sessionPending) return
  error.value = ''
  const input = emailInput.value ?? otpInput.value
  input?.focus({ preventScroll: true })
  emit('retry-session')
}

async function validateRequest() {
  const trimmed = email.value.trim()
  if (!trimmed) invalid.email = 'Email wajib diisi.'
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed))
    invalid.email = 'Masukkan alamat email yang valid.'
  else invalid.email = ''

  if (!invalid.email) return true
  await nextTick()
  shakeField(emailInput.value)
  emailInput.value?.focus({ preventScroll: true })
  emailInput.value?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  return false
}

async function validateConfirm() {
  if (!form.otp) invalid.otp = 'Kode enam digit wajib diisi.'
  else if (!/^\d{6}$/.test(form.otp)) invalid.otp = 'Masukkan 6 digit angka.'
  else invalid.otp = ''

  const passwordBytes = new TextEncoder().encode(form.new_password).length
  if (!form.new_password) invalid.new_password = 'Password baru wajib diisi.'
  else if (passwordBytes < 12) invalid.new_password = 'Password minimal 12 byte.'
  else if (passwordBytes > 72) invalid.new_password = 'Password maksimal 72 byte.'
  else invalid.new_password = ''

  if (!form.confirm_password) invalid.confirm_password = 'Konfirmasi password wajib diisi.'
  else if (form.confirm_password !== form.new_password)
    invalid.confirm_password = 'Konfirmasi password tidak cocok.'
  else invalid.confirm_password = ''

  const ordered: Array<[string, HTMLInputElement | undefined]> = [
    [invalid.otp, otpInput.value],
    [invalid.new_password, newPasswordInput.value],
    [invalid.confirm_password, confirmPasswordInput.value],
  ]
  const firstInvalid = ordered.find(([message]) => Boolean(message))?.[1]
  if (!firstInvalid) return true

  await nextTick()
  for (const [message, input] of ordered) {
    if (message) shakeField(input)
  }
  firstInvalid.focus({ preventScroll: true })
  firstInvalid.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  return false
}

async function request() {
  if (pending.value || props.sessionPending) return
  const resending = Boolean(challenge.value)
  error.value = ''
  if (!resending && !(await validateRequest())) return
  if (!active || pending.value || props.sessionPending) return

  pending.value = 'request'
  status.value = 'Meminta kode reset.'
  resendNote.value = false
  try {
    if (!auth.csrf) await refreshSession(sessionRead.signal)
    if (!active) return
    const { data } = await api<{ data: { challenge_id: string } }>(
      '/auth/password-reset/request',
      write('POST', { email: email.value.trim() }),
    )
    if (!active) return
    challenge.value = data.challenge_id
    form.otp = ''
    invalid.otp = ''
    resendNote.value = resending
    status.value = resending ? 'Permintaan kode baru diterima.' : 'Masukkan kode enam digit.'
    await nextTick()
    if (!active) return
    otpInput.value?.focus()
  } catch (reason) {
    if (!active) return
    status.value = ''
    error.value = errorText(reason)
    await nextTick()
    if (!active) return
    errorAlert.value?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  } finally {
    if (active) pending.value = null
  }
}

async function confirm() {
  if (pending.value || props.sessionPending) return
  error.value = ''
  if (!(await validateConfirm())) return
  if (!active || pending.value || props.sessionPending) return

  pending.value = 'confirm'
  status.value = 'Menyimpan password.'
  resendNote.value = false
  try {
    if (!auth.csrf) await refreshSession(sessionRead.signal)
    if (!active) return
    await api(
      '/auth/password-reset/confirm',
      write('POST', { challenge_id: challenge.value, ...form }),
    )
    if (!active) return
    await router.replace({ path: '/login', query: { reset: '1' } })
  } catch (reason) {
    if (!active) return
    status.value = ''
    error.value = errorText(reason)
    await nextTick()
    if (!active) return
    errorAlert.value?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  } finally {
    if (active) pending.value = null
  }
}
</script>

<template>
  <div class="public-page public-auth">
    <PublicHeader mode="login" />

    <main class="public-wrap auth-main">
      <section class="auth-sign-in reset-section" aria-labelledby="reset-title">
        <h1 id="reset-title" ref="heading" tabindex="-1">Reset password</h1>
        <p class="auth-intro">
          {{
            challenge
              ? resendNote
                ? 'Permintaan kode baru diterima. Periksa kotak masuk Anda.'
                : 'Jika akun memenuhi syarat, kode reset akan dikirim. Periksa kotak masuk Anda.'
              : 'Masukkan email akun petugas untuk menerima kode verifikasi.'
          }}
        </p>
        <p role="status" class="sr-only">{{ status }}</p>

        <div v-if="sessionError && !auth.csrf" class="reset-session-alert" role="alert">
          <p class="auth-error">
            <CircleAlert :size="15" aria-hidden="true" />
            <span>{{ sessionError }}</span>
          </p>
          <button
            type="button"
            class="reset-secondary"
            :aria-disabled="Boolean(sessionPending || pending)"
            @click="retrySession"
          >
            <RefreshCw :size="15" :class="{ 'auth-spinner': sessionPending }" aria-hidden="true" />
            {{ sessionPending ? 'Memeriksa sesi…' : 'Coba lagi' }}
          </button>
        </div>

        <form v-if="!challenge" class="auth-form" novalidate @submit.prevent="request">
          <div class="auth-field">
            <label for="reset-email">Email akun</label>
            <div class="auth-control">
              <input
                id="reset-email"
                ref="emailInput"
                v-model="email"
                type="email"
                autocomplete="email"
                autocapitalize="none"
                spellcheck="false"
                required
                :readonly="Boolean(pending)"
                maxlength="50"
                :aria-invalid="Boolean(invalid.email) || undefined"
                :aria-describedby="invalid.email ? 'reset-email-error' : undefined"
                @input="invalid.email = ''"
              />
            </div>
            <div ref="errorAlert" class="auth-message-space auth-form-error">
              <Transition name="auth-feedback">
                <p v-if="invalid.email" id="reset-email-error" key="email" class="auth-error">
                  {{ invalid.email }}
                </p>
                <p v-else-if="error" key="server" class="auth-error" role="alert">
                  <CircleAlert :size="15" aria-hidden="true" /> {{ error }}
                </p>
              </Transition>
            </div>
          </div>

          <button type="submit" class="public-primary auth-submit" :aria-disabled="Boolean(sessionPending || pending)">
            {{ pending === 'request' ? 'Meminta kode…' : sessionPending ? 'Menyiapkan sesi…' : 'Minta kode reset' }}
            <LoaderCircle v-if="sessionPending || pending === 'request'" :size="17" class="auth-spinner" aria-hidden="true" />
            <ArrowRight v-else :size="17" class="public-action-icon" aria-hidden="true" />
          </button>
        </form>

        <form v-else class="auth-form" novalidate @submit.prevent="confirm">
          <div class="auth-field">
            <label for="reset-otp">Kode enam digit</label>
            <div class="auth-control reset-otp-control">
              <input
                id="reset-otp"
                ref="otpInput"
                v-model="form.otp"
                type="text"
                inputmode="numeric"
                autocomplete="one-time-code"
                pattern="[0-9]{6}"
                maxlength="6"
                required
                :readonly="Boolean(pending)"
                class="reset-otp-input"
                :aria-invalid="Boolean(invalid.otp) || undefined"
                :aria-describedby="invalid.otp ? 'reset-otp-error' : undefined"
                @input="invalid.otp = ''"
              />
            </div>
            <div class="auth-message-space">
              <Transition name="auth-feedback">
                <p v-if="invalid.otp" id="reset-otp-error" class="auth-error">
                  {{ invalid.otp }}
                </p>
              </Transition>
            </div>
          </div>

          <div class="auth-field">
            <label for="reset-new-password">Password baru</label>
            <div class="auth-control auth-password">
              <input
                id="reset-new-password"
                ref="newPasswordInput"
                v-model="form.new_password"
                :type="showNewPassword ? 'text' : 'password'"
                autocomplete="new-password"
                required
                :readonly="Boolean(pending)"
                minlength="12"
                :aria-invalid="Boolean(invalid.new_password) || undefined"
                :aria-describedby="
                  invalid.new_password
                    ? 'reset-password-hint reset-new-password-error'
                    : 'reset-password-hint'
                "
                @input="invalid.new_password = ''"
              />
              <button
                type="button"
                class="icon-button auth-toggle"
                :aria-label="showNewPassword ? 'Sembunyikan password baru' : 'Tampilkan password baru'"
                :aria-pressed="showNewPassword"
                @click="showNewPassword = !showNewPassword"
              >
                <component :is="showNewPassword ? EyeOff : Eye" :size="17" aria-hidden="true" />
              </button>
            </div>
            <p id="reset-password-hint" class="reset-hint">Gunakan 12 karakter atau lebih.</p>
            <div class="auth-message-space">
              <Transition name="auth-feedback">
                <p v-if="invalid.new_password" id="reset-new-password-error" class="auth-error">
                  {{ invalid.new_password }}
                </p>
              </Transition>
            </div>
          </div>

          <div class="auth-field">
            <label for="reset-confirm-password">Konfirmasi password</label>
            <div class="auth-control auth-password">
              <input
                id="reset-confirm-password"
                ref="confirmPasswordInput"
                v-model="form.confirm_password"
                :type="showConfirmPassword ? 'text' : 'password'"
                autocomplete="new-password"
                required
                :readonly="Boolean(pending)"
                minlength="12"
                :aria-invalid="Boolean(invalid.confirm_password) || undefined"
                :aria-describedby="invalid.confirm_password ? 'reset-confirm-password-error' : undefined"
                @input="invalid.confirm_password = ''"
              />
              <button
                type="button"
                class="icon-button auth-toggle"
                :aria-label="
                  showConfirmPassword
                    ? 'Sembunyikan konfirmasi password'
                    : 'Tampilkan konfirmasi password'
                "
                :aria-pressed="showConfirmPassword"
                @click="showConfirmPassword = !showConfirmPassword"
              >
                <component :is="showConfirmPassword ? EyeOff : Eye" :size="17" aria-hidden="true" />
              </button>
            </div>
            <div ref="errorAlert" class="auth-message-space auth-form-error">
              <Transition name="auth-feedback">
                <p
                  v-if="invalid.confirm_password"
                  id="reset-confirm-password-error"
                  key="confirm"
                  class="auth-error"
                >
                  {{ invalid.confirm_password }}
                </p>
                <p v-else-if="error" key="server" class="auth-error" role="alert">
                  <CircleAlert :size="15" aria-hidden="true" /> {{ error }}
                </p>
              </Transition>
            </div>
          </div>

          <div class="reset-actions">
            <button
              type="submit"
              class="public-primary auth-submit"
              :aria-disabled="Boolean(pending)"
            >
              {{ pending === 'confirm' ? 'Menyimpan…' : 'Ganti password' }}
              <LoaderCircle
                v-if="pending === 'confirm'"
                :size="17"
                class="auth-spinner"
                aria-hidden="true"
              />
              <ArrowRight v-else :size="17" class="public-action-icon" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="reset-secondary"
              :aria-disabled="Boolean(pending)"
              @click="request"
            >
              {{ pending === 'request' ? 'Meminta kode…' : 'Minta kode baru' }}
            </button>
          </div>
        </form>

        <RouterLink class="public-text-link auth-recovery" to="/login">
          Kembali ke halaman masuk
        </RouterLink>
      </section>

      <img class="auth-illustration" :src="community" alt="" width="640" height="454" />
    </main>
  </div>
</template>

<style scoped>
.reset-session-alert {
  margin-top: 16px;
  padding: 12px 14px;
  border: 1px solid #d9b6b8;
  border-radius: 8px;
  background: #fff6f5;
  display: grid;
  gap: 10px;
  justify-items: start;
}

.reset-otp-control {
  max-width: 11.5rem;
}

.reset-otp-input {
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.18em;
  text-align: center;
}

.reset-hint {
  margin-top: 4px;
  color: var(--public-muted);
  font-size: 0.8rem;
}

.reset-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.reset-actions .auth-submit {
  flex: 1 1 11rem;
  width: auto;
}

.reset-actions .reset-secondary {
  flex-grow: 1;
}

.reset-secondary {
  min-height: 44px;
  padding-inline: 14px;
  border: 1px solid #8d897b;
  border-radius: 8px;
  background: #fffdfa;
  color: var(--public-ink);
  font-size: 0.875rem;
  font-weight: 600;
  transition:
    background-color var(--public-motion),
    transform var(--public-motion);
}

.reset-secondary:active:not([aria-disabled='true']) {
  transform: scale(0.97);
}

.reset-secondary[aria-disabled='true'] {
  cursor: wait;
  opacity: 0.72;
  transform: none;
}

@media (hover: hover) and (pointer: fine) {
  .reset-secondary:hover:not([aria-disabled='true']) {
    background: #ebe9dc;
  }
}

@media (prefers-reduced-motion: reduce) {
  .reset-secondary:active:not([aria-disabled='true']) {
    transform: none;
  }
}
</style>
