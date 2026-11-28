<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  ArrowDownUp,
  ArrowLeft,
  ArrowRight,
  Plus,
  Search,
} from 'lucide-vue-next'
import {
  ageInYears,
  api,
  auth,
  errorText,
  jakartaToday,
  type Child,
  type Page,
} from './api'
import LoadingStatus from './LoadingStatus.vue'
import { readRw } from './report-scope'
import WorkbookFlow from './WorkbookFlow.vue'

const route = useRoute()
const result = ref<Page<Child>>()
const workbook = ref<HTMLDialogElement>()
const compact = ref(
  localStorage.getItem('paaredi:records-density') === 'compact',
)
watch(compact, (value) =>
  localStorage.setItem(
    'paaredi:records-density',
    value ? 'compact' : 'comfortable',
  ),
)
const referenceDate = jakartaToday()
const search = ref('')
const submitted = ref('')
const page = ref(1)
const size = ref(10)
const rw = ref<number | ''>(auth.actor?.rw_scope ?? readRw(route.query.rw))
const rt = ref<number | ''>('')
const sort = ref('id')
const direction = ref('asc')
const pending = ref(false)
const error = ref('')
let request: AbortController | undefined
const filters = computed(() => {
  const query = new URLSearchParams({
    search: submitted.value,
    sort: sort.value,
    direction: direction.value,
  })
  if (rw.value) query.set('rw', String(rw.value))
  if (rt.value) query.set('rt', String(rt.value))
  return query.toString()
})
async function load() {
  request?.abort()
  const current = new AbortController()
  request = current
  pending.value = true
  error.value = ''
  try {
    const rows = await api<Page<Child>>(
      `/children?${filters.value}&page=${page.value}&page_size=${size.value}`,
      { signal: current.signal },
    )
    if (!current.signal.aborted) result.value = rows
  } catch (reason) {
    if (!current.signal.aborted) error.value = errorText(reason)
  } finally {
    if (!current.signal.aborted) pending.value = false
  }
}
watch([page, size, filters], () => void load(), { immediate: true })
onUnmounted(() => request?.abort())
function apply() {
  page.value = 1
  submitted.value = search.value.trim()
}
function reset() {
  search.value = ''
  submitted.value = ''
  rw.value = auth.actor?.rw_scope ?? ''
  rt.value = ''
  page.value = 1
}
function order(key: string) {
  direction.value =
    sort.value === key && direction.value === 'asc' ? 'desc' : 'asc'
  sort.value = key
  page.value = 1
}
const number = new Intl.NumberFormat('id-ID')
</script>

<template>
  <section>
    <header class="page-heading">
      <div>
        <p class="eyebrow">
          {{
            auth.actor?.rw_scope
              ? 'RW ' + auth.actor.rw_scope
              : 'Seluruh wilayah'
          }}
        </p>
        <h1>Data anak</h1>
        <p>Cari dan perbarui catatan pendataan anak.</p>
      </div>
      <RouterLink class="button primary" to="/data-anak/baru"
        ><Plus :size="18" />Tambah anak</RouterLink
      >
    </header>
    <div class="panel record-panel" :class="{ compact }">
      <form class="toolbar" @submit.prevent="apply">
        <label class="search-field"
          >Cari data anak<span
            ><Search :size="17" aria-hidden="true" /><input
              v-model="search"
              placeholder="Nama, orang tua, NIK, atau alamat"
              maxlength="200" /></span
        ></label>
        <label
          >RW<select
            v-model="rw"
            :disabled="Boolean(auth.actor?.rw_scope)"
            @change="page = 1"
          >
            <option value="">Semua RW</option>
            <option v-for="district in 12" :key="district" :value="district">
              {{ district }}
            </option>
          </select></label
        >
        <label
          >RT<input
            v-model.number="rt"
            type="number"
            min="1"
            step="1"
            @change="page = 1"
        /></label>
        <button>Cari</button
        ><button
          v-if="submitted || (rw && !auth.actor?.rw_scope) || rt"
          type="button"
          class="quiet"
          @click="reset"
        >
          Reset
        </button>
      </form>
      <div class="table-heading">
        <span role="status">{{
          result ? number.format(result.pagination.total) + ' catatan' : ''
        }}</span>
        <label class="checkbox density"
          ><input v-model="compact" type="checkbox" />Tabel ringkas</label
        >
        <div class="link-row">
          <button class="quiet" @click="workbook?.showModal()">
            Impor Excel</button
          ><a :href="'/api/v1/excel/children/export?' + filters">Ekspor hasil</a
          ><a href="/api/v1/excel/children/template">Template Excel</a>
        </div>
      </div>
      <p v-if="error" class="error" role="alert">
        {{ error }} <button class="quiet" @click="load">Coba lagi</button>
      </p>
      <LoadingStatus
        v-if="pending"
        label="Memuat data anak"
        :inline="Boolean(result)"
      />
      <div
        v-if="result?.data.length"
        class="table-scroll"
        role="region"
        aria-label="Tabel data anak"
        tabindex="0"
        :aria-busy="pending"
      >
        <table>
          <thead>
            <tr>
              <th scope="col">No.</th>
              <th
                v-for="[key, label] in [
                  ['name', 'Nama anak'],
                  ['parent_name', 'Orang tua'],
                  ['gender', 'Gender'],
                  ['date_of_birth', 'Tanggal lahir'],
                  ['rt', 'RT'],
                  ['rw', 'RW'],
                ]"
                :key="key"
                scope="col"
                :aria-sort="
                  sort === key
                    ? direction === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : undefined
                "
              >
                <button class="sort" @click="order(key)">
                  {{ label }}<ArrowDownUp :size="13" aria-hidden="true" />
                </button>
              </th>
              <th scope="col">Tindakan</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, index) in result.data" :key="row.id">
              <td>
                {{
                  (result.pagination.page - 1) * result.pagination.page_size +
                  index +
                  1
                }}
              </td>
              <th scope="row">
                <RouterLink :to="'/data-anak/' + row.id">{{
                  row.name
                }}</RouterLink>
              </th>
              <td>{{ row.parent_name }}</td>
              <td>{{ row.gender }}</td>
              <td>
                <time :datetime="row.date_of_birth">{{
                  row.date_of_birth
                }}</time
                ><small class="age"
                  >{{
                    ageInYears(row.date_of_birth, referenceDate)
                  }}
                  tahun</small
                >
              </td>
              <td>{{ row.rt ?? '—' }}</td>
              <td>{{ row.rw }}</td>
              <td>
                <RouterLink
                  class="row-action"
                  :to="'/data-anak/' + row.id + '/edit'"
                  :aria-label="'Edit ' + row.name"
                  >Edit</RouterLink
                >
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else-if="result && !pending && !error" class="empty">
        <h2>
          {{
            submitted || rt || (rw && !auth.actor?.rw_scope)
              ? 'Tidak ada hasil'
              : page > 1
                ? 'Halaman ini kosong'
                : 'Belum ada data anak'
          }}
        </h2>
        <button v-if="page > 1" class="quiet" @click="page = 1">
          Kembali ke halaman pertama
        </button>
        <button
          v-else-if="submitted || rt || (rw && !auth.actor?.rw_scope)"
          class="quiet"
          @click="reset"
        >
          Reset pencarian dan filter
        </button>
        <RouterLink v-else class="button" to="/data-anak/baru"
          >Tambah catatan pertama</RouterLink
        >
      </div>
      <div v-if="result" class="pagination">
        <small>Usia per {{ referenceDate }}</small>
        <label
          >Baris per halaman<select v-model="size" @change="page = 1">
            <option v-for="n in [10, 20, 50, 100]" :key="n" :value="n">
              {{ n }}
            </option>
          </select></label
        >
        <div>
          <button
            class="icon-button"
            aria-label="Halaman sebelumnya"
            :disabled="page <= 1 || pending"
            @click="page--"
          >
            <ArrowLeft :size="17" />
          </button>
          <span>{{ page }} / {{ result.pagination.total_pages }}</span>
          <button
            class="icon-button"
            aria-label="Halaman berikutnya"
            :disabled="page >= result.pagination.total_pages || pending"
            @click="page++"
          >
            <ArrowRight :size="17" />
          </button>
        </div>
      </div>
    </div>
    <dialog ref="workbook" aria-labelledby="workbook-title">
      <div class="dialog-heading">
        <h2 id="workbook-title">Impor data anak</h2>
        <form method="dialog"><button>Tutup</button></form>
      </div>
      <WorkbookFlow kind="import" @done="load" />
    </dialog>
  </section>
</template>
