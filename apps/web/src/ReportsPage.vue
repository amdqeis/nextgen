<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Plus } from 'lucide-vue-next'
import { api, auth, errorText, type Child, type Page } from './api'
import LoadingStatus from './LoadingStatus.vue'

interface Group {
  group?: string
  label?: string
  count_l?: number
  count_p?: number
  total: number
}
interface Report {
  reference_date: string
  groups?: Group[]
  total?: number
  metrics?: Record<string, number>
}
const route = useRoute()
const mode = computed(
  () =>
    ({
      '/dashboard': 'dashboard',
      '/kelompok-usia': 'age-groups',
      '/data-kb': 'kb',
      '/grafik': 'chart',
    })[route.path] ?? 'dashboard',
)
const title = computed(
  () =>
    ({
      dashboard: 'Ringkasan pendataan',
      'age-groups': 'Rekap kelompok usia',
      kb: 'Rekap KB',
      chart: 'Distribusi usia',
    })[mode.value],
)
const queryDate = ref(
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(
    new Date(),
  ),
)
const rw = ref<number | ''>(auth.actor?.rw_scope ?? '')
const appliedDate = ref(queryDate.value)
const appliedRw = ref(rw.value)
const rwSeries = ref<Array<{ rw: number; total: number }>>()
const chartByRw = ref(false)
const pending = ref(false)
const error = ref('')
const report = ref<Report>()
const members = ref<Page<Child & { age_years: number }>>()
const group = ref('')
const memberError = ref('')
const gender = ref('')
let request: AbortController | undefined
let memberRequest: AbortController | undefined
const number = new Intl.NumberFormat('id-ID')
const filters = computed(() => {
  const params = new URLSearchParams()
  if (appliedDate.value) params.set('reference_date', appliedDate.value)
  if (appliedRw.value && !chartByRw.value)
    params.set('rw', String(appliedRw.value))
  return params.toString()
})
async function load() {
  request?.abort()
  memberRequest?.abort()
  group.value = ''
  members.value = undefined
  memberError.value = ''
  const current = new AbortController()
  request = current
  pending.value = true
  error.value = ''
  const endpoint =
    mode.value === 'dashboard'
      ? '/dashboard'
      : mode.value === 'chart'
        ? chartByRw.value
          ? '/charts/by-rw'
          : '/charts/age-distribution'
        : '/reports/' + mode.value
  if (chartByRw.value) {
    try {
      const response = await api<{
        data: {
          groups: Array<{ rw: number; total: number }>
          reference_date: string
        }
      }>(endpoint + '?' + filters.value, { signal: current.signal })
      if (!current.signal.aborted) {
        rwSeries.value = response.data.groups
        report.value = { reference_date: response.data.reference_date }
      }
    } catch (reason) {
      if (!current.signal.aborted) error.value = errorText(reason)
    } finally {
      if (!current.signal.aborted) pending.value = false
    }
    return
  }
  rwSeries.value = undefined
  try {
    const response = await api<{ data: Report }>(
      endpoint + '?' + filters.value,
      { signal: current.signal },
    )
    if (!current.signal.aborted) {
      report.value = response.data
    }
  } catch (reason) {
    if (!current.signal.aborted) error.value = errorText(reason)
  } finally {
    if (!current.signal.aborted) pending.value = false
  }
}
async function loadMembers(selected: string, page = 1, selectedGender = '') {
  memberRequest?.abort()
  const current = new AbortController()
  memberRequest = current
  group.value = selected
  gender.value = selectedGender
  members.value = undefined
  memberError.value = ''
  const query = new URLSearchParams(filters.value)
  query.set('group', selected)
  query.set('page', String(page))
  if (selectedGender) query.set('gender', selectedGender)
  if (report.value) query.set('reference_date', report.value.reference_date)
  try {
    const result = await api<Page<Child & { age_years: number }>>(
      '/reports/' + mode.value + '/members?' + query,
      { signal: current.signal },
    )
    if (!current.signal.aborted) members.value = result
  } catch (reason) {
    if (!current.signal.aborted) memberError.value = errorText(reason)
  }
}
function applyFilters() {
  appliedDate.value = queryDate.value
  appliedRw.value = rw.value
}
watch([filters, chartByRw], () => void load(), { immediate: true })
onUnmounted(() => {
  request?.abort()
  memberRequest?.abort()
})
const max = computed(() =>
  Math.max(1, ...(report.value?.groups ?? []).map((group) => group.total)),
)
const metricLabels: Record<string, string> = {
  count_l: 'Laki-laki',
  count_p: 'Perempuan',
  akte: 'Memiliki akta kelahiran',
  kia: 'Memiliki KIA',
  ktp: 'Memiliki KTP',
}
</script>

<template>
  <section>
    <header class="page-heading">
      <div>
        <p class="eyebrow">
          {{ auth.actor?.rw_scope ? 'RW ' + auth.actor.rw_scope : 'Kelurahan' }}
        </p>
        <h1>{{ title }}</h1>
        <p>Data berdasarkan wilayah dan tanggal acuan.</p>
      </div>
      <RouterLink
        v-if="mode === 'dashboard'"
        class="button primary"
        to="/data-anak/baru"
        ><Plus :size="18" />Tambah anak</RouterLink
      >
      <a
        v-else-if="mode !== 'chart' && report && !pending"
        class="button"
        :href="'/api/v1/excel/reports/' + mode + '?' + filters"
        >Unduh rekap Excel</a
      >
    </header>
    <nav
      v-if="mode !== 'dashboard'"
      aria-label="Jenis rekap"
      class="report-tabs"
    >
      <RouterLink to="/kelompok-usia">Kelompok usia</RouterLink
      ><RouterLink to="/data-kb">Rekap KB</RouterLink
      ><RouterLink to="/grafik">Grafik usia</RouterLink>
    </nav>
    <form class="panel toolbar report-filters" @submit.prevent="applyFilters">
      <label>Tanggal acuan<input v-model="queryDate" type="date" /></label>
      <label v-if="!chartByRw"
        >Wilayah<select v-model="rw" :disabled="Boolean(auth.actor?.rw_scope)">
          <option value="">Semua RW</option>
          <option v-for="district in 12" :key="district" :value="district">
            RW {{ district }}
          </option>
        </select></label
      >
      <label v-if="mode === 'chart' && !auth.actor?.rw_scope"
        >Grafik<select v-model="chartByRw">
          <option :value="false">Distribusi usia</option>
          <option :value="true">Perbandingan RW</option>
        </select></label
      >
      <button>Terapkan</button>
    </form>
    <p v-if="error" class="error" role="alert">
      {{ error }} <button class="quiet" @click="load">Coba lagi</button>
    </p>
    <LoadingStatus
      v-if="pending"
      label="Memuat rekap wilayah"
      :inline="Boolean(report)"
    />
    <template v-if="report">
      <div v-if="report.metrics" class="dashboard-grid">
        <article class="panel total-panel">
          <p>Total anak tercatat</p>
          <strong>{{ number.format(report.metrics.total) }}</strong>
          <p>Per {{ report.reference_date }}</p>
          <RouterLink class="button" to="/data-anak">Buka data anak</RouterLink>
        </article>
        <section class="panel metric-panel">
          <h2>Kelengkapan dan demografi</h2>
          <dl>
            <template v-for="(label, key) in metricLabels" :key="key"
              ><dt>{{ label }}</dt>
              <dd>{{ number.format(report.metrics[key]) }}</dd></template
            >
          </dl>
        </section>
      </div>
      <article v-else-if="rwSeries" class="panel">
        <div class="table-heading">
          <b>Jumlah catatan per RW</b
          ><span>Per {{ report.reference_date }}</span>
        </div>
        <div class="chart" aria-hidden="true">
          <div v-for="item in rwSeries" :key="item.rw">
            <span
              :style="{
                height:
                  (100 * item.total) /
                    Math.max(1, ...rwSeries.map((row) => row.total)) +
                  '%',
              }"
            ></span
            ><small>{{ item.rw }}</small>
          </div>
        </div>
        <div
          class="table-scroll"
          role="region"
          aria-label="Jumlah catatan per RW"
          tabindex="0"
        >
          <table>
            <thead>
              <tr>
                <th scope="col">Wilayah</th>
                <th scope="col">Jumlah anak</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in rwSeries" :key="item.rw">
                <th scope="row">RW {{ item.rw }}</th>
                <td>{{ item.total }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </article>
      <article v-else-if="report.groups" class="panel">
        <div class="table-heading">
          <b>{{ number.format(report.total ?? 0) }} anak</b
          ><span>Per {{ report.reference_date }}</span>
        </div>
        <div
          v-if="mode === 'chart' && report.total"
          class="chart"
          aria-hidden="true"
        >
          <div v-for="item in report.groups" :key="item.label">
            <span :style="{ height: (100 * item.total) / max + '%' }"></span
            ><small>{{ item.label }}</small>
          </div>
        </div>
        <div v-if="!report.total" class="empty">
          <h2>Belum ada data pada cakupan ini</h2>
          <p>Ubah tanggal acuan atau wilayah untuk melihat hasil lain.</p>
        </div>
        <div
          class="table-scroll"
          role="region"
          aria-label="Tabel rekap usia"
          tabindex="0"
        >
          <table>
            <thead>
              <tr>
                <th scope="col">Usia (tahun)</th>
                <th v-if="mode !== 'chart'" scope="col">Laki-laki</th>
                <th v-if="mode !== 'chart'" scope="col">Perempuan</th>
                <th scope="col">Jumlah</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in report.groups" :key="item.group ?? item.label">
                <th scope="row">
                  <button
                    v-if="item.group && item.total"
                    class="quiet"
                    @click="loadMembers(item.group)"
                  >
                    {{ item.group }}</button
                  ><span v-else>{{ item.group ?? item.label }}</span>
                </th>
                <td v-if="mode !== 'chart'">
                  <button
                    v-if="item.group && item.count_l"
                    class="quiet"
                    :aria-label="'Laki-laki usia ' + item.group"
                    @click="loadMembers(item.group, 1, 'L')"
                  >
                    {{ item.count_l }}</button
                  ><span v-else>0</span>
                </td>
                <td v-if="mode !== 'chart'">
                  <button
                    v-if="item.group && item.count_p"
                    class="quiet"
                    :aria-label="'Perempuan usia ' + item.group"
                    @click="loadMembers(item.group, 1, 'P')"
                  >
                    {{ item.count_p }}</button
                  ><span v-else>0</span>
                </td>
                <td>{{ item.total }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </article>
      <section v-if="group" class="panel metric-panel">
        <h2>
          {{
            gender === 'L'
              ? 'Laki-laki'
              : gender === 'P'
                ? 'Perempuan'
                : 'Anggota'
          }}
          usia {{ group }} tahun
        </h2>
        <p v-if="memberError" class="error" role="alert">{{ memberError }}</p>
        <LoadingStatus
          v-else-if="!members"
          label="Memuat anggota kelompok"
          :inline="true"
        />
        <template v-if="members"
          ><ul>
            <li v-for="member in members.data" :key="member.id">
              <RouterLink :to="'/data-anak/' + member.id">{{
                member.name
              }}</RouterLink>
              · {{ member.age_years }} tahun
            </li>
          </ul>
          <div v-if="members.pagination.total_pages > 1" class="actions">
            <button
              :disabled="members.pagination.page <= 1"
              @click="loadMembers(group, members.pagination.page - 1, gender)"
            >
              Sebelumnya
            </button>
            <button
              :disabled="
                members.pagination.page >= members.pagination.total_pages
              "
              @click="loadMembers(group, members.pagination.page + 1, gender)"
            >
              Berikutnya
            </button>
          </div></template
        >
      </section>
    </template>
  </section>
</template>
