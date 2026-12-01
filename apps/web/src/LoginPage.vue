<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { ArrowLeft, ArrowRight, Check, CircleAlert, Eye, EyeOff, LoaderCircle } from 'lucide-vue-next'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { api, ApiError, auth, errorText, refreshSession, write, type Actor } from './api'
import { canAccessRoute, signedInHome } from './auth-routes'
import './landing.css'
import './login-page.css'
import posyanduHero from './assets/paaredi-posyandu-hero.webp'

const props = defineProps<{ sessionPending?: boolean; sessionError?: string }>()
const route = useRoute()
const router = useRouter()
const heading = ref<HTMLHeadingElement>()
const usernameInput = ref<HTMLInputElement>()
const passwordInput = ref<HTMLInputElement>()
const notice = ref<HTMLElement>()
const formFeedback = ref<HTMLElement>()
const username = ref('')
const password = ref('')
const rememberMe = ref(false)
const visible = ref(false)
const submitting = ref(false)
const signedIn = ref(false)
const error = ref('')
const credentialsRejected = ref(false)
const feedback = computed(() => error.value || (!submitting.value && props.sessionError) || '')
const busy = computed(() => submitting.value || props.sessionPending)
let signInComplete = false
const invalid = reactive({ username: false, password: false })
const shakes = new WeakMap<HTMLElement, Animation>()

onMounted(() => (notice.value ?? heading.value)?.focus({ preventScroll: true }))
onBeforeRouteLeave(() => !submitting.value || signInComplete)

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

function destination(actor: Actor, next: unknown) {
  const fallback = signedInHome(actor)
  if (
    actor.must_change_password ||
    typeof next !== 'string' ||
    !next.startsWith('/') ||
    next.startsWith('//') ||
    next.includes('\\')
  ) return fallback

  const match = router.resolve(next)
  if (match.meta.public || match.name === 'not-found' || !canAccessRoute(actor, match.meta)) {
    return fallback
  }
  return match.fullPath
}

function clearFieldError(field: keyof typeof invalid) {
  invalid[field] = false
  if (credentialsRejected.value) {
    credentialsRejected.value = false
    error.value = ''
  }
}

async function submit() {
  if (busy.value) return
  error.value = ''
  credentialsRejected.value = false
  invalid.username = username.value.trim() === ''
  invalid.password = password.value === ''
  if (invalid.username || invalid.password) {
    await nextTick()
    if (invalid.username) shakeField(usernameInput.value)
    if (invalid.password) shakeField(passwordInput.value)
    const first = invalid.username ? usernameInput.value : passwordInput.value
    first?.focus({ preventScroll: true })
    first?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    return
  }

  submitting.value = true
  let checkingCredentials = false
  try {
    if (!auth.csrf) await refreshSession()
    if (!auth.actor) {
      checkingCredentials = true
      await api('/auth/login', write('POST', {
        username: username.value,
        password: password.value,
        remember_me: rememberMe.value || undefined,
      }))
      checkingCredentials = false
      auth.csrf = ''
      signedIn.value = true
      await refreshSession()
    }
    if (!auth.actor) throw new Error('Session unavailable')
    signedIn.value = true
    signInComplete = true
    await router.replace(destination(auth.actor, route.query.next))
  } catch (reason) {
    signedIn.value = false
    signInComplete = false
    credentialsRejected.value = checkingCredentials && reason instanceof ApiError && reason.status === 401
    error.value = credentialsRejected.value ? 'Username atau password salah.' : errorText(reason)
    await nextTick()
    if (credentialsRejected.value) {
      shakeField(usernameInput.value)
      shakeField(passwordInput.value)
      passwordInput.value?.focus({ preventScroll: true })
    }
    formFeedback.value?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="public-page public-auth login-page">
    <div class="login-scene">
      <div class="login-backdrop" aria-hidden="true">
        <img
          class="login-hero-art"
          :src="posyanduHero"
          alt=""
          width="1672"
          height="941"
          fetchpriority="high"
        />
        <div class="login-scrim"></div>
      </div>

      <main class="public-wrap login-stage">
        <RouterLink to="/" class="public-text-link login-back" :aria-disabled="submitting || undefined">
          <ArrowLeft :size="16" aria-hidden="true" /> Kembali ke beranda
        </RouterLink>

        <section class="auth-sign-in login-card public-reveal" aria-labelledby="login-title">
        <h1 id="login-title" ref="heading" tabindex="-1">Masuk ke PAAREDI</h1>
        <p class="auth-intro">Gunakan akun petugas RW atau kelurahan Anda.</p>
        <p
          v-if="route.query.expired || route.query.reset"
          ref="notice"
          class="auth-notice"
          role="status"
          tabindex="-1"
        >
          {{ route.query.reset ? 'Password diperbarui. Silakan masuk.' : 'Sesi berakhir. Silakan masuk kembali.' }}
        </p>

        <form class="auth-form" novalidate @submit.prevent="submit">
          <div class="auth-field">
            <label for="auth-username">Username</label>
            <div class="auth-control">
              <input
                id="auth-username"
                ref="usernameInput"
                v-model="username"
                autocomplete="username"
                autocapitalize="none"
                spellcheck="false"
                required
                :readonly="submitting"
                maxlength="80"
                :aria-invalid="invalid.username || credentialsRejected || undefined"
                :aria-describedby="invalid.username ? 'username-error' : credentialsRejected ? 'login-feedback' : undefined"
                @input="clearFieldError('username')"
              />
            </div>
            <div class="auth-message-space">
              <Transition name="auth-feedback" :css="!submitting">
                <p v-if="invalid.username" id="username-error" class="auth-error">
                  Username wajib diisi.
                </p>
              </Transition>
            </div>
          </div>

          <div class="auth-field">
            <label for="auth-password">Password</label>
            <div class="auth-control auth-password">
              <input
                id="auth-password"
                ref="passwordInput"
                v-model="password"
                :type="visible ? 'text' : 'password'"
                autocomplete="current-password"
                required
                :readonly="submitting"
                :aria-invalid="invalid.password || credentialsRejected || undefined"
                :aria-describedby="invalid.password ? 'password-error' : credentialsRejected ? 'login-feedback' : undefined"
                @input="clearFieldError('password')"
              />
              <button
                type="button"
                class="icon-button auth-toggle"
                :aria-label="visible ? 'Sembunyikan password' : 'Tampilkan password'"
                :aria-pressed="visible"
                @click="visible = !visible"
              >
                <component :is="visible ? EyeOff : Eye" :size="17" aria-hidden="true" />
              </button>
            </div>
            <div ref="formFeedback" class="auth-message-space auth-form-error">
              <Transition name="auth-feedback" :css="!submitting">
                <p v-if="invalid.password" id="password-error" key="password" class="auth-error">
                  Password wajib diisi.
                </p>
                <p v-else-if="feedback" id="login-feedback" key="server" class="auth-error" role="alert">
                  <CircleAlert :size="15" aria-hidden="true" /> {{ feedback }}
                </p>
              </Transition>
            </div>
          </div>

          <div class="auth-actions">
            <label class="auth-remember">
              <input v-model="rememberMe" type="checkbox" :disabled="submitting" />
              <span>Ingat saya selama 30 hari</span>
            </label>
            <button type="submit" class="public-primary auth-submit" :aria-disabled="Boolean(busy)">
              {{ signedIn ? 'Berhasil masuk' : submitting ? 'Memeriksa…' : sessionPending ? 'Menyiapkan sesi…' : 'Masuk' }}
              <Check v-if="signedIn" :size="17" class="auth-success" aria-hidden="true" />
              <LoaderCircle v-else-if="busy" :size="17" class="auth-spinner" aria-hidden="true" />
              <ArrowRight v-else :size="17" class="public-action-icon" aria-hidden="true" />
            </button>
          </div>
          <p class="sr-only" role="status">
            {{ signedIn ? 'Berhasil masuk.' : submitting ? 'Memeriksa akun.' : sessionPending ? 'Menyiapkan sesi.' : '' }}
          </p>
        </form>

        <RouterLink to="/forgot-password" class="public-text-link auth-recovery" :aria-disabled="submitting">
          Lupa password?
        </RouterLink>
        <p class="auth-account-note">Akun petugas disiapkan oleh admin.</p>
        </section>
      </main>
    </div>
  </div>
</template>
