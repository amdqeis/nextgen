<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ArrowRight, BarChart3, CalendarDays, ClipboardList, FileCheck,
  FileSpreadsheet, MapPin, Plus, RefreshCw, UserRound, UsersRound,
} from 'lucide-vue-next'
import { api, auth, errorText } from './api'
import type { paths } from './api-schema'
import { readReferenceDate, readRw, reportQuery } from './report-scope'
import LoadingStatus from './LoadingStatus.vue'

type DashboardResponse = paths['/dashboard']['get']['responses'][200]['content']['application/json']
type AgeResponse = paths['/reports/{kind}']['get']['responses'][200]['content']['application/json']

const route = useRoute()
const router = useRouter()
const lockedRw = computed(() => auth.actor?.rw_scope)
const date = computed(() => readReferenceDate(route.query.reference_date))
const rw = computed(() => lockedRw.value ?? readRw(route.query.rw))
const draftDate = ref(date.value)
const draftRw = ref(rw.value)
const summary = ref<DashboardResponse['data']>()
const ages = ref<AgeResponse['data']>()
const summaryPending = ref(false)
const agePending = ref(false)
const summaryError = ref('')
const ageError = ref('')
let summaryRequest: AbortController | undefined
let ageRequest: AbortController | undefined

const number = new Intl.NumberFormat('id-ID')
const dateFormat = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'UTC' })
const query = computed(() => reportQuery(date.value, rw.value))
const scope = computed(() => rw.value ? 'RW ' + rw.value : 'Semua RW')
const scopeDate = computed(() => dateFormat.format(new Date(date.value)))
const activeDate = computed(() => summary.value?.reference_date ?? date.value)
const activeRw = computed(() => summary.value ? summary.value.rw ?? '' : rw.value)
const metrics = computed(() => summary.value?.metrics)
const indicators = [
  { key: 'total', label: 'Total anak', icon: UsersRound },
  { key: 'count_l', label: 'Laki-laki', icon: null },
  { key: 'count_p', label: 'Perempuan', icon: null },
  { key: 'akte', label: 'Memiliki akta', icon: FileCheck },
] as const
const documentTypes = [
  { key: 'akte', label: 'Akta kelahiran' },
  { key: 'kia', label: 'KIA' },
  { key: 'ktp', label: 'KTP' },
] as const
const shortcuts = [
  { label: 'Data anak', path: '/data-anak', icon: ClipboardList },
  { label: 'Rekap kelompok usia', path: '/rekap', hash: '#kelompok-usia', icon: UsersRound },
  { label: 'Rekap KB', path: '/rekap', hash: '#data-kb', icon: FileSpreadsheet },
  { label: 'Grafik usia', path: '/rekap', hash: '#grafik', icon: BarChart3 },
]
const maxAgeCount = computed(() => Math.max(1, ...(ages.value?.groups.map((item) => item.total) ?? [])))
const exportHref = computed(() => '/api/v1/excel/reports/age-groups?' + apiQuery())
const exportDisabled = computed(() => agePending.value || Boolean(ageError.value))
const isRefreshing = computed(() => summaryPending.value || agePending.value)
const POLL_INTERVAL_MS = 60_000
const FOCUS_COOLDOWN_MS = 2_000
let lastFetchAt = 0
let pollTimer: ReturnType<typeof setInterval> | undefined

function apiQuery() {
  const params = new URLSearchParams({ reference_date: query.value.reference_date })
  if (query.value.rw) params.set('rw', query.value.rw)
  return params.toString()
}

async function loadSummary() {
  summaryRequest?.abort()
  const current = new AbortController()
  summaryRequest = current
  summaryPending.value = true
  summaryError.value = ''
  lastFetchAt = Date.now()
  try {
    const { data } = await api<DashboardResponse>('/dashboard?' + apiQuery(), { signal: current.signal })
    if (!current.signal.aborted) summary.value = data
  } catch (error) {
    if (!current.signal.aborted) summaryError.value = errorText(error)
  } finally {
    if (!current.signal.aborted) summaryPending.value = false
  }
}

async function loadAges() {
  ageRequest?.abort()
  const current = new AbortController()
  ageRequest = current
  agePending.value = true
  ageError.value = ''
  lastFetchAt = Date.now()
  try {
    const { data } = await api<AgeResponse>('/reports/age-groups?' + apiQuery(), { signal: current.signal })
    if (!current.signal.aborted) ages.value = data
  } catch (error) {
    if (!current.signal.aborted) ageError.value = errorText(error)
  } finally {
    if (!current.signal.aborted) agePending.value = false
  }
}

function refreshAll() {
  void loadSummary()
  void loadAges()
}

function backgroundRefresh() {
  if (document.visibilityState !== 'visible' || isRefreshing.value) return
  if (Date.now() - lastFetchAt < FOCUS_COOLDOWN_MS) return
  refreshAll()
}

function onVisibilityChange() {
  if (document.visibilityState === 'visible') backgroundRefresh()
}

function onExportClick(event: MouseEvent) {
  if (exportDisabled.value) event.preventDefault()
}

function apply() {
  return router.replace({ query: reportQuery(draftDate.value, draftRw.value) })
}

function barScale(value: number, total: number) {
  return total ? value / total : 0
}

watch([date, rw], () => {
  draftDate.value = date.value
  draftRw.value = rw.value
  refreshAll()
}, { immediate: true })

onMounted(() => {
  window.addEventListener('focus', backgroundRefresh)
  document.addEventListener('visibilitychange', onVisibilityChange)
  pollTimer = setInterval(backgroundRefresh, POLL_INTERVAL_MS)
})

onUnmounted(() => {
  window.removeEventListener('focus', backgroundRefresh)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  if (pollTimer !== undefined) clearInterval(pollTimer)
  summaryRequest?.abort()
  ageRequest?.abort()
})
</script>

<template>
  <section class="overview-dashboard" aria-labelledby="overview-title">
    <div class="overview-topline">
      <span class="wordmark">PAAREDI</span>
      <RouterLink class="overview-account overview-control" to="/account" aria-label="Akun saya">
        <span class="overview-account-icon"><UserRound :size="17" aria-hidden="true" /></span>
        <span class="overview-account-name">{{ auth.actor?.username }}</span>
      </RouterLink>
    </div>
    <header class="overview-heading">
      <div>
        <h1 id="overview-title">Ringkasan pendataan</h1>
        <p>Data anak, kelompok usia, dan kelengkapan dokumen per wilayah.</p>
      </div>
      <div class="overview-heading-actions">
        <button
          type="button"
          class="button overview-control"
          :disabled="isRefreshing"
          @click="refreshAll"
        >
          <RefreshCw :size="16" aria-hidden="true" />
          {{ isRefreshing ? 'Memperbarui…' : 'Perbarui' }}
        </button>
        <RouterLink
          class="button primary overview-control"
          :to="{ path: '/data-anak', query: query.rw ? { editor: 'add', rw: query.rw } : { editor: 'add' } }"
        >
          <Plus :size="18" aria-hidden="true" /> Tambah anak
        </RouterLink>
      </div>
    </header>

    <div class="overview-layout overview-enter">
      <aside class="overview-panel overview-scope" aria-labelledby="scope-title">
        <div class="overview-panel-heading">
          <span class="overview-symbol"><CalendarDays :size="19" aria-hidden="true" /></span>
          <div>
            <h2 id="scope-title">Cakupan data</h2>
            <p>{{ scopeDate }}</p>
          </div>
        </div>
        <p class="overview-scope-label"><MapPin :size="15" aria-hidden="true" /> {{ scope }}</p>
        <form class="overview-filters" @submit.prevent="apply">
          <label>
            Tanggal acuan
            <input v-model="draftDate" class="overview-control" type="date" required />
          </label>
          <label>
            Wilayah
            <select v-model="draftRw" class="overview-control" :disabled="Boolean(lockedRw)">
              <option v-if="!lockedRw" value="">Semua RW</option>
              <option v-for="district in lockedRw ? [lockedRw] : 12" :key="district" :value="district">
                RW {{ district }}
              </option>
            </select>
          </label>
          <button class="overview-control" :disabled="draftDate === date && draftRw === rw">Terapkan</button>
        </form>
      </aside>

      <div class="overview-main">
        <template v-if="!metrics">
          <div v-if="summaryError" class="overview-feedback">
            <p class="error" role="alert">{{ summaryError }}</p>
            <button type="button" class="overview-control" @click="loadSummary">Coba lagi</button>
          </div>
          <LoadingStatus v-if="summaryPending" label="Memuat ringkasan pendataan" :inline="false" />
        </template>
        <div v-else class="overview-indicators-block">
          <div class="overview-status-slot" aria-live="polite">
            <template v-if="summaryError">
              <span class="error" role="alert">{{ summaryError }}</span>
              <button type="button" class="overview-control overview-retry-inline" @click="loadSummary">Coba lagi</button>
              <span class="overview-stale-note">
                Menampilkan hasil terakhir · {{ activeRw ? 'RW ' + activeRw : 'Semua RW' }},
                {{ dateFormat.format(new Date(activeDate)) }}
              </span>
            </template>
            <span v-else-if="summaryPending" class="overview-stale-note">
              Memperbarui ringkasan · {{ activeRw ? 'RW ' + activeRw : 'Semua RW' }},
              {{ dateFormat.format(new Date(activeDate)) }}
            </span>
          </div>
          <dl class="overview-indicators">
            <div v-for="item in indicators" :key="item.key" class="overview-metric">
              <dt>
                <component :is="item.icon" v-if="item.icon" :size="15" aria-hidden="true" />
                {{ item.label }}
              </dt>
              <dd>{{ number.format(metrics[item.key]) }}</dd>
            </div>
          </dl>
        </div>

        <section class="overview-panel overview-ages" aria-labelledby="ages-title">
          <header class="overview-panel-heading overview-panel-actions">
            <div>
              <h2 id="ages-title">Kelompok usia</h2>
              <p>Anak berusia 0–24 tahun pada tanggal acuan</p>
            </div>
            <RouterLink class="button overview-control" :to="{ path: '/rekap', hash: '#kelompok-usia', query }">
              Lihat rekap <ArrowRight class="overview-action-icon" :size="16" aria-hidden="true" />
            </RouterLink>
          </header>
          <template v-if="!ages">
            <div v-if="ageError" class="overview-feedback">
              <p class="error" role="alert">{{ ageError }}</p>
              <button type="button" class="overview-control" @click="loadAges">Coba lagi</button>
            </div>
            <LoadingStatus v-if="agePending" label="Memuat kelompok usia" :inline="false" />
          </template>
          <template v-else>
            <div class="overview-status-slot overview-panel-status" aria-live="polite">
              <template v-if="ageError">
                <span class="error" role="alert">{{ ageError }}</span>
                <button type="button" class="overview-control overview-retry-inline" @click="loadAges">Coba lagi</button>
                <span class="overview-stale-note">
                  Menampilkan hasil terakhir · {{ ages.rw ? 'RW ' + ages.rw : 'Semua RW' }},
                  {{ dateFormat.format(new Date(ages.reference_date)) }}
                </span>
              </template>
              <span v-else-if="agePending" class="overview-stale-note">
                Memperbarui kelompok usia · {{ ages.rw ? 'RW ' + ages.rw : 'Semua RW' }},
                {{ dateFormat.format(new Date(ages.reference_date)) }}
              </span>
            </div>
            <div v-show="!ages.total" class="overview-empty">
              <strong>Belum ada data usia 0–24 tahun</strong>
              <p>Ubah tanggal acuan atau cakupan wilayah untuk melihat hasil lain.</p>
            </div>
            <table v-show="ages.total > 0" class="overview-age-table">
              <thead>
                <tr><th scope="col">Usia</th><th scope="col">Jumlah anak</th></tr>
              </thead>
              <tbody>
                <tr v-for="group in ages.groups" :key="group.group">
                  <th scope="row">{{ group.group }} tahun</th>
                  <td>
                    <div class="overview-age-value">
                      <span class="overview-track" aria-hidden="true">
                        <span class="overview-bar" :style="{ '--bar-scale': barScale(group.total, maxAgeCount) }"></span>
                      </span>
                      <strong>{{ number.format(group.total) }}</strong>
                    </div>
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr><th scope="row">Total usia 0–24</th><td>{{ number.format(ages.total) }}</td></tr>
              </tfoot>
            </table>
            <footer class="overview-panel-footer">
              <a
                class="button overview-control"
                :href="exportDisabled ? undefined : exportHref"
                :aria-disabled="exportDisabled ? 'true' : undefined"
                :tabindex="exportDisabled ? -1 : undefined"
                @click="onExportClick"
              >
                <FileSpreadsheet :size="16" aria-hidden="true" /> Unduh rekap Excel
              </a>
            </footer>
          </template>
        </section>
      </div>

      <section class="overview-panel overview-documents" aria-labelledby="documents-title">
        <div class="overview-panel-heading">
          <span class="overview-symbol"><FileCheck :size="19" aria-hidden="true" /></span>
          <div>
            <h2 id="documents-title">Kelengkapan dokumen</h2>
            <p v-if="metrics">Dari {{ number.format(metrics.total) }} anak tercatat</p>
            <p v-else>Memuat ringkasan dokumen…</p>
          </div>
        </div>
        <template v-if="!metrics">
          <div v-if="summaryError" class="overview-feedback overview-panel-feedback">
            <p class="error" role="alert">{{ summaryError }}</p>
          </div>
          <LoadingStatus v-if="summaryPending" label="Memuat kelengkapan dokumen" :inline="false" />
        </template>
        <template v-else>
          <div class="overview-status-slot overview-panel-status" aria-live="polite">
            <span v-if="summaryPending || summaryError" class="overview-stale-note">
              Menampilkan hasil terakhir.
            </span>
          </div>
          <div v-show="!metrics.total" class="overview-empty">
            <strong>Belum ada anak pada cakupan ini</strong>
            <p>Ubah filter atau tambahkan catatan anak.</p>
          </div>
          <div v-show="metrics.total > 0" class="overview-document-list">
            <div v-for="item in documentTypes" :key="item.key" class="overview-document">
              <h3>{{ item.label }}</h3>
              <span class="overview-track" aria-hidden="true">
                <span class="overview-bar" :style="{ '--bar-scale': barScale(metrics[item.key], metrics.total) }"></span>
              </span>
              <div class="overview-document-values">
                <span>{{ number.format(metrics[item.key]) }} memiliki</span>
                <span>{{ number.format(metrics.total - metrics[item.key]) }} belum</span>
              </div>
            </div>
          </div>
        </template>
      </section>

      <nav class="overview-panel overview-shortcuts" aria-labelledby="shortcuts-title">
        <div class="overview-panel-heading"><h2 id="shortcuts-title">Akses cepat</h2></div>
        <RouterLink
          v-for="item in shortcuts" :key="item.path + (item.hash ?? '')"
          class="overview-shortcut overview-control"
          :to="item.path === '/data-anak' ? { path: item.path, query: { rw: query.rw } } : { path: item.path, hash: item.hash, query }"
        >
          <component :is="item.icon" :size="17" aria-hidden="true" />
          {{ item.label }}
          <ArrowRight class="overview-action-icon" :size="15" aria-hidden="true" />
        </RouterLink>
      </nav>
    </div>
  </section>
</template>

<style scoped src="./dashboard.css"></style>
<style src="./dashboard-motion.css"></style>
