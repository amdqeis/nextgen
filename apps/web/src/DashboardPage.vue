<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ArrowRight, BarChart3, CalendarDays, ClipboardList, FileCheck,
  FileSpreadsheet, MapPin, Plus, UserRound, UsersRound,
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
  { label: 'Rekap kelompok usia', path: '/kelompok-usia', icon: UsersRound },
  { label: 'Rekap KB', path: '/data-kb', icon: FileSpreadsheet },
  { label: 'Grafik usia', path: '/grafik', icon: BarChart3 },
]
const maxAgeCount = computed(() => Math.max(1, ...(ages.value?.groups.map((item) => item.total) ?? [])))
const exportHref = computed(() => '/api/v1/excel/reports/age-groups?' + apiQuery())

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
  try {
    const { data } = await api<AgeResponse>('/reports/age-groups?' + apiQuery(), { signal: current.signal })
    if (!current.signal.aborted) ages.value = data
  } catch (error) {
    if (!current.signal.aborted) ageError.value = errorText(error)
  } finally {
    if (!current.signal.aborted) agePending.value = false
  }
}

function apply() {
  return router.replace({ query: reportQuery(draftDate.value, draftRw.value) })
}

function percent(value: number, total: number) {
  return total ? (100 * value) / total : 0
}

watch([date, rw], () => {
  draftDate.value = date.value
  draftRw.value = rw.value
  void loadSummary()
  void loadAges()
}, { immediate: true })

onUnmounted(() => {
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
      <RouterLink class="button primary overview-control" to="/data-anak/baru">
        <Plus :size="18" aria-hidden="true" /> Tambah anak
      </RouterLink>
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
        <div v-if="summaryError" class="overview-feedback">
          <p class="error" role="alert">{{ summaryError }}</p>
          <button class="overview-control" @click="loadSummary">Coba lagi</button>
        </div>
        <LoadingStatus v-if="summaryPending" label="Memuat ringkasan pendataan" :inline="Boolean(summary)" />
        <p v-if="summary && (summaryPending || summaryError)" class="overview-caption">
          Menampilkan hasil terakhir · {{ activeRw ? 'RW ' + activeRw : 'Semua RW' }},
          {{ dateFormat.format(new Date(activeDate)) }}
        </p>
        <dl v-if="metrics" class="overview-indicators">
          <div v-for="item in indicators" :key="item.key" class="overview-metric">
            <dt>
              <component :is="item.icon" v-if="item.icon" :size="15" aria-hidden="true" />
              {{ item.label }}
            </dt>
            <dd>{{ number.format(metrics[item.key]) }}</dd>
          </div>
        </dl>

        <section class="overview-panel overview-ages" aria-labelledby="ages-title">
          <header class="overview-panel-heading overview-panel-actions">
            <div>
              <h2 id="ages-title">Kelompok usia</h2>
              <p>Anak berusia 0–24 tahun pada tanggal acuan</p>
            </div>
            <RouterLink class="button overview-control" :to="{ path: '/kelompok-usia', query }">
              Lihat rekap <ArrowRight class="overview-action-icon" :size="16" aria-hidden="true" />
            </RouterLink>
          </header>
          <div v-if="ageError" class="overview-feedback">
            <p class="error" role="alert">{{ ageError }}</p>
            <button class="overview-control" @click="loadAges">Coba lagi</button>
          </div>
          <LoadingStatus v-if="agePending" label="Memuat kelompok usia" :inline="Boolean(ages)" />
          <p v-if="ages && (agePending || ageError)" class="overview-caption">
            Menampilkan hasil terakhir · {{ ages.rw ? 'RW ' + ages.rw : 'Semua RW' }},
            {{ dateFormat.format(new Date(ages.reference_date)) }}
          </p>
          <template v-if="ages">
            <div v-if="!ages.total" class="overview-empty">
              <strong>Belum ada data usia 0–24 tahun</strong>
              <p>Ubah tanggal acuan atau cakupan wilayah untuk melihat hasil lain.</p>
            </div>
            <table v-else class="overview-age-table">
              <thead>
                <tr><th scope="col">Usia</th><th scope="col">Jumlah anak</th></tr>
              </thead>
              <tbody>
                <tr v-for="group in ages.groups" :key="group.group">
                  <th scope="row">{{ group.group }} tahun</th>
                  <td>
                    <div class="overview-age-value">
                      <span class="overview-track" aria-hidden="true">
                        <span class="overview-bar" :style="{ width: percent(group.total, maxAgeCount) + '%' }"></span>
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
            <footer v-if="!agePending && !ageError" class="overview-panel-footer">
              <a class="button overview-control" :href="exportHref">
                <FileSpreadsheet :size="16" aria-hidden="true" /> Unduh rekap Excel
              </a>
            </footer>
          </template>
        </section>
      </div>

      <section v-if="metrics" class="overview-panel overview-documents" aria-labelledby="documents-title">
        <div class="overview-panel-heading">
          <span class="overview-symbol"><FileCheck :size="19" aria-hidden="true" /></span>
          <div>
            <h2 id="documents-title">Kelengkapan dokumen</h2>
            <p>Dari {{ number.format(metrics.total) }} anak tercatat</p>
          </div>
        </div>
        <p v-if="summaryPending || summaryError" class="overview-caption">Menampilkan hasil terakhir.</p>
        <div v-if="!metrics.total" class="overview-empty">
          <strong>Belum ada anak pada cakupan ini</strong>
          <p>Ubah filter atau tambahkan catatan anak.</p>
        </div>
        <div v-else class="overview-document-list">
          <div v-for="item in documentTypes" :key="item.key" class="overview-document">
            <h3>{{ item.label }}</h3>
            <span class="overview-track" aria-hidden="true">
              <span class="overview-bar" :style="{ width: percent(metrics[item.key], metrics.total) + '%' }"></span>
            </span>
            <div class="overview-document-values">
              <span>{{ number.format(metrics[item.key]) }} memiliki</span>
              <span>{{ number.format(metrics.total - metrics[item.key]) }} belum</span>
            </div>
          </div>
        </div>
      </section>

      <nav class="overview-panel overview-shortcuts" aria-labelledby="shortcuts-title">
        <div class="overview-panel-heading"><h2 id="shortcuts-title">Akses cepat</h2></div>
        <RouterLink
          v-for="item in shortcuts" :key="item.path"
          class="overview-shortcut overview-control"
          :to="{ path: item.path, query: item.path === '/data-anak' ? { rw: query.rw } : query }"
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
