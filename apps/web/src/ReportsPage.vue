<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { CalendarDays, MapPin, RotateCcw } from 'lucide-vue-next'
import { api, auth, errorText } from './api'
import type { paths } from './api-schema'
import {
  DEFAULT_AGE_RANGES,
  type AgeRange,
  aggregateAgeDistribution,
  countAgeRange,
  formatAgeRangeLabel,
  parseCustomAgeRange,
} from './age-ranges'
import { readReferenceDate, readRw, reportQuery } from './report-scope'
import ReportGroupPanel from './ReportGroupPanel.vue'
import ReportChartPanel, { type ChartDatum } from './ReportChartPanel.vue'
import ReportComparisonPanel from './ReportComparisonPanel.vue'
import './reports.css'

type GroupReportResponse = paths['/reports/{kind}']['get']['responses'][200]['content']['application/json']
type AgeDistributionResponse = paths['/charts/age-distribution']['get']['responses'][200]['content']['application/json']
type ByRwResponse = paths['/charts/by-rw']['get']['responses'][200]['content']['application/json']

const route = useRoute()
const router = useRouter()
const lockedRw = computed(() => auth.actor?.rw_scope ?? null)

const queryDate = ref(readReferenceDate(route.query.reference_date))
const rw = ref<number | ''>(lockedRw.value ?? readRw(route.query.rw))
const appliedDate = ref(queryDate.value)
const appliedRw = ref<number | ''>(rw.value)

const ageReport = ref<GroupReportResponse['data']>()
const agePending = ref(false)
const ageError = ref('')

const kbReport = ref<GroupReportResponse['data']>()
const kbPending = ref(false)
const kbError = ref('')

const ageDist = ref<AgeDistributionResponse['data']>()
const loadedDistFilters = ref<string | null>(null)
const distPending = ref(false)
const distError = ref('')

const rwSeries = ref<ByRwResponse['data']>()
const rwPending = ref(false)
const rwError = ref('')

let ageRequest: AbortController | undefined
let kbRequest: AbortController | undefined
let distRequest: AbortController | undefined
let rwRequest: AbortController | undefined

const dateFormat = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'UTC' })
const number = new Intl.NumberFormat('id-ID')
const canViewByRw = computed(() => !lockedRw.value && !appliedRw.value)

const filters = computed(() => {
  const params = new URLSearchParams()
  if (appliedDate.value) params.set('reference_date', appliedDate.value)
  if (appliedRw.value) params.set('rw', String(appliedRw.value))
  return params.toString()
})

const scopeLabel = computed(() => (appliedRw.value ? `RW ${appliedRw.value}` : 'Semua RW'))
const scopeDateLabel = computed(() => dateFormat.format(new Date(appliedDate.value)))

const customAgeDraft = ref('')
const appliedCustomRange = ref<AgeRange | null>(null)
const customAgeError = ref('')
const rangeShake = ref(false)
let shakeTimer: ReturnType<typeof setTimeout> | undefined

const hasCurrentAgeDistribution = computed(
  () =>
    Boolean(ageDist.value) &&
    loadedDistFilters.value === filters.value &&
    !distError.value &&
    !distPending.value,
)

const appliedCustomRangeLabel = computed(() =>
  appliedCustomRange.value ? formatAgeRangeLabel(appliedCustomRange.value) : '',
)

const customAgeCount = computed(() =>
  appliedCustomRange.value && hasCurrentAgeDistribution.value && ageDist.value
    ? countAgeRange(ageDist.value.groups, appliedCustomRange.value)
    : null,
)

const customAgeDescribedBy = computed(() =>
  customAgeError.value ? 'custom-age-error custom-age-hint' : 'custom-age-hint',
)

const ageDistItems = computed<ChartDatum[]>(() =>
  ageDist.value
    ? aggregateAgeDistribution(ageDist.value.groups, DEFAULT_AGE_RANGES)
    : [],
)

const rwChartItems = computed<ChartDatum[]>(() =>
  (rwSeries.value?.groups ?? []).map((item) => ({
    key: item.rw,
    label: `RW ${item.rw}`,
    total: item.total,
    ariaLabel: `RW ${item.rw}: ${item.total} anak`,
  })),
)

async function loadAgeGroups() {
  ageRequest?.abort()
  const current = new AbortController()
  ageRequest = current
  agePending.value = true
  ageError.value = ''
  try {
    const response = await api<GroupReportResponse>(
      '/reports/age-groups?' + filters.value,
      { signal: current.signal },
    )
    if (!current.signal.aborted) ageReport.value = response.data
  } catch (reason) {
    if (!current.signal.aborted) ageError.value = errorText(reason)
  } finally {
    if (!current.signal.aborted) agePending.value = false
  }
}

async function loadKbGroups() {
  kbRequest?.abort()
  const current = new AbortController()
  kbRequest = current
  kbPending.value = true
  kbError.value = ''
  try {
    const response = await api<GroupReportResponse>(
      '/reports/kb?' + filters.value,
      { signal: current.signal },
    )
    if (!current.signal.aborted) kbReport.value = response.data
  } catch (reason) {
    if (!current.signal.aborted) kbError.value = errorText(reason)
  } finally {
    if (!current.signal.aborted) kbPending.value = false
  }
}

async function loadAgeDistribution() {
  distRequest?.abort()
  const current = new AbortController()
  distRequest = current
  const requestFilters = filters.value
  distPending.value = true
  distError.value = ''
  try {
    const response = await api<AgeDistributionResponse>(
      '/charts/age-distribution?' + requestFilters,
      { signal: current.signal },
    )
    if (!current.signal.aborted) {
      ageDist.value = response.data
      loadedDistFilters.value = requestFilters
    }
  } catch (reason) {
    if (!current.signal.aborted) {
      loadedDistFilters.value = null
      distError.value = errorText(reason)
    }
  } finally {
    if (!current.signal.aborted) distPending.value = false
  }
}

async function loadByRw() {
  rwRequest?.abort()
  if (!canViewByRw.value) {
    rwSeries.value = undefined
    rwError.value = ''
    rwPending.value = false
    return
  }
  const current = new AbortController()
  rwRequest = current
  rwPending.value = true
  rwError.value = ''
  try {
    const params = new URLSearchParams()
    if (appliedDate.value) params.set('reference_date', appliedDate.value)
    const response = await api<ByRwResponse>(
      '/charts/by-rw?' + params.toString(),
      { signal: current.signal },
    )
    if (!current.signal.aborted) rwSeries.value = response.data
  } catch (reason) {
    if (!current.signal.aborted) rwError.value = errorText(reason)
  } finally {
    if (!current.signal.aborted) rwPending.value = false
  }
}

function loadAll() {
  void loadAgeGroups()
  void loadKbGroups()
  void loadAgeDistribution()
  void loadByRw()
}

function triggerRangeShake() {
  if (shakeTimer) clearTimeout(shakeTimer)
  rangeShake.value = false
  requestAnimationFrame(() => {
    rangeShake.value = true
    shakeTimer = setTimeout(() => {
      rangeShake.value = false
    }, 380)
  })
}

function clearRangeError() {
  customAgeError.value = ''
}

function clearCustomAgeRange() {
  customAgeDraft.value = ''
  appliedCustomRange.value = null
  customAgeError.value = ''
}

function applyCustomAgeRange() {
  const result = parseCustomAgeRange(customAgeDraft.value)
  if (!result.ok) {
    customAgeError.value = result.message
    triggerRangeShake()
    return
  }
  customAgeError.value = ''
  appliedCustomRange.value = result.range
  customAgeDraft.value = result.canonical
}

function applyFilters() {
  return router.replace({
    query: reportQuery(queryDate.value, rw.value),
    hash: route.hash || undefined,
  })
}

watch([() => route.query.reference_date, () => route.query.rw], ([date, district]) => {
  queryDate.value = appliedDate.value = readReferenceDate(date)
  rw.value = appliedRw.value = lockedRw.value ?? readRw(district)
})

watch(
  [appliedDate, appliedRw, lockedRw],
  () => {
    loadAll()
  },
  { immediate: true },
)

onUnmounted(() => {
  if (shakeTimer) clearTimeout(shakeTimer)
  ageRequest?.abort()
  kbRequest?.abort()
  distRequest?.abort()
  rwRequest?.abort()
})
</script>

<template>
  <section class="reports-page" aria-labelledby="reports-title">
    <header class="reports-header">
      <div>
        <p class="eyebrow">
          {{ lockedRw ? 'RW ' + lockedRw : 'Kelurahan' }}
        </p>
        <h1 id="reports-title">Rekap pendataan</h1>
        <p>Kelompok usia, data KB, distribusi usia, dan perbandingan wilayah dalam satu halaman.</p>
      </div>
    </header>

    <form class="panel reports-filter-bar" @submit.prevent="applyFilters">
      <div class="reports-filter-fields">
        <label>
          Tanggal acuan
          <input v-model="queryDate" type="date" required />
        </label>
        <label>
          Wilayah
          <select v-model="rw" :disabled="Boolean(lockedRw)">
            <option v-if="!lockedRw" value="">Semua RW</option>
            <option v-for="district in lockedRw ? [lockedRw] : 12" :key="district" :value="district">
              RW {{ district }}
            </option>
          </select>
        </label>
        <button :disabled="queryDate === appliedDate && rw === appliedRw">Terapkan</button>
      </div>
      <div class="reports-filter-summary">
        <span class="reports-scope-pill"><MapPin :size="14" aria-hidden="true" /> {{ scopeLabel }}</span>
        <span class="reports-scope-pill"><CalendarDays :size="14" aria-hidden="true" /> {{ scopeDateLabel }}</span>
      </div>
    </form>

    <div class="reports-sections">
      <div class="reports-tables-grid">
        <ReportGroupPanel
          id="kelompok-usia"
          title="Kelompok usia"
          subtitle="Pendataan anak usia 0–24 tahun."
          kind="age-groups"
          group-label="Usia (tahun)"
          :report="ageReport"
          :pending="agePending"
          :error="ageError"
          :filters-query="filters"
          @retry="loadAgeGroups"
        />

        <ReportGroupPanel
          id="data-kb"
          title="Data KB"
          subtitle="Kelompok usia untuk rekap keluarga berencana."
          kind="kb"
          group-label="Kelompok"
          :report="kbReport"
          :pending="kbPending"
          :error="kbError"
          :filters-query="filters"
          scroll-reveal="mobile"
          @retry="loadKbGroups"
        />
      </div>

      <div id="grafik" class="reports-charts-grid">
        <ReportChartPanel
          id="distribusi-usia"
          title="Distribusi usia"
          subtitle="Rekap sebaran usia bawaan 0–2, 3–6, dan 7–10 tahun."
          unit-label="Rentang usia (tahun)"
          :items="ageDistItems"
          :reference-date="ageDist?.reference_date"
          :pending="distPending"
          :error="distError"
          table-caption="Tabel distribusi usia sesuai rentang bawaan"
          scroll-reveal
          @retry="loadAgeDistribution"
        >
          <template #controls>
            <form
              class="age-range-controls"
              novalidate
              aria-label="Hitung rentang usia custom"
              @submit.prevent="applyCustomAgeRange"
            >
              <div class="custom-age-field">
                <label for="custom-age-range">Rentang usia custom</label>
                <div
                  class="custom-age-row"
                  :data-invalid="Boolean(customAgeError) || undefined"
                  :data-shake="rangeShake && Boolean(customAgeError) ? 'true' : undefined"
                >
                  <input
                    id="custom-age-range"
                    v-model="customAgeDraft"
                    type="text"
                    placeholder="Contoh: 4–8"
                    autocomplete="off"
                    :aria-invalid="Boolean(customAgeError) || undefined"
                    :aria-describedby="customAgeDescribedBy"
                    @input="clearRangeError"
                  />
                  <button type="submit" class="primary" :disabled="distPending">Hitung</button>
                  <button
                    type="button"
                    class="age-range-tertiary"
                    :disabled="!customAgeDraft.trim() && !appliedCustomRange && !customAgeError"
                    @click="clearCustomAgeRange"
                  >
                    <RotateCcw :size="14" aria-hidden="true" />
                    Reset
                  </button>
                </div>
                <p id="custom-age-hint" class="age-range-hint">
                  Usia 0–24 tahun. Contoh 4–8.
                </p>
              </div>

              <p
                v-if="customAgeError"
                id="custom-age-error"
                class="age-range-error"
                role="alert"
                :data-shake="rangeShake ? 'true' : undefined"
              >
                {{ customAgeError }}
              </p>

              <div
                v-if="appliedCustomRange && !distError"
                class="custom-age-result"
                role="status"
                aria-live="polite"
              >
                <template v-if="hasCurrentAgeDistribution && customAgeCount !== null">
                  <span class="custom-age-result-label">
                    Rentang custom <strong>{{ appliedCustomRangeLabel }} tahun</strong>
                  </span>
                  <span class="custom-age-result-value">
                    <strong>{{ number.format(customAgeCount) }}</strong> anak
                  </span>
                  <span class="custom-age-result-note">
                    Terpisah dari total bawaan · {{ scopeLabel }}
                  </span>
                </template>
                <template v-else>
                  <span class="custom-age-result-label">
                    Rentang custom <strong>{{ appliedCustomRangeLabel }} tahun</strong>
                  </span>
                  <span class="custom-age-result-note">
                    Menunggu data {{ scopeLabel }} ({{ scopeDateLabel }})…
                  </span>
                </template>
              </div>
            </form>
          </template>
        </ReportChartPanel>

        <ReportComparisonPanel
          :age-report="ageReport"
          :kb-report="kbReport"
          :age-pending="agePending"
          :kb-pending="kbPending"
          :age-error="ageError"
          :kb-error="kbError"
          scroll-reveal
        />
        <ReportChartPanel
          v-if="canViewByRw"
          id="per-rw"
          title="Perbandingan per RW"
          subtitle="Jumlah catatan anak per wilayah RW pada tanggal acuan."
          unit-label="Wilayah"
          :items="rwChartItems"
          :reference-date="rwSeries?.reference_date"
          :pending="rwPending"
          :error="rwError"
          table-caption="Tabel jumlah catatan anak per RW"
          :tinted="true"
          scroll-reveal
          @retry="loadByRw"
        />
      </div>
    </div>
  </section>
</template>
