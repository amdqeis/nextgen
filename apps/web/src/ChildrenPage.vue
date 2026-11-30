<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import {
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
  useRoute,
  useRouter,
} from 'vue-router'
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
import ChildForm from './ChildForm.vue'
import {
  type ChildPanelMode,
  buildChildPanelQuery,
  parseChildPanelQuery,
} from './child-editor'
import './child-editor.css'
import LoadingStatus from './LoadingStatus.vue'
import { readRw } from './report-scope'
import WorkbookFlow from './WorkbookFlow.vue'

const route = useRoute()
const router = useRouter()
const result = ref<Page<Child>>()
const workbook = ref<HTMLDialogElement>()
const childEditor = ref<InstanceType<typeof ChildForm>>()
const addTrigger = ref<{ $el?: HTMLElement }>()
let lastTriggerEl: HTMLElement | null = null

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
const notice = ref('')
let request: AbortController | undefined

const panelState = computed(() => parseChildPanelQuery(route.query))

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
    if (!current.signal.aborted) {
      result.value = rows
      if (rows.pagination.total_pages >= 1 && page.value > rows.pagination.total_pages) {
        page.value = rows.pagination.total_pages
      }
    }
  } catch (reason) {
    if (!current.signal.aborted) error.value = errorText(reason)
  } finally {
    if (!current.signal.aborted) pending.value = false
  }
}

watch([page, size, filters], () => void load(), { immediate: true })

watch(
  () => route.query.rw,
  (nextRw) => {
    if (auth.actor?.rw_scope) return
    const parsed = readRw(nextRw)
    if (parsed !== rw.value) {
      rw.value = parsed
      page.value = 1
    }
  },
)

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
  if (!auth.actor?.rw_scope && route.query.rw) {
    void router.replace({
      path: '/data-anak',
      query: buildChildPanelQuery(route.query, panelState.value, ''),
    })
  }
}

function onRwChange() {
  page.value = 1
  if (auth.actor?.rw_scope) return
  void router.replace({
    path: '/data-anak',
    query: buildChildPanelQuery(route.query, panelState.value, rw.value),
  })
}

function order(key: string) {
  direction.value =
    sort.value === key && direction.value === 'asc' ? 'desc' : 'asc'
  sort.value = key
  page.value = 1
}

function panelTarget(next: { mode: ChildPanelMode; id?: number | null } | null) {
  return {
    path: '/data-anak',
    query: buildChildPanelQuery(route.query, next, rw.value),
  }
}

function rememberTrigger(event: MouseEvent | KeyboardEvent) {
  if (event.currentTarget instanceof HTMLElement) {
    lastTriggerEl = event.currentTarget
  }
}

function restoreFocus() {
  void nextTick(() => {
    if (lastTriggerEl && document.contains(lastTriggerEl)) {
      lastTriggerEl.focus()
      lastTriggerEl = null
      return
    }
    const fallback =
      addTrigger.value?.$el ?? document.getElementById('workspace')
    fallback?.focus()
    lastTriggerEl = null
  })
}

watch(
  panelState,
  (next, prev) => {
    if (next && (!prev || next.mode !== prev.mode || next.id !== prev.id)) {
      void nextTick(() => {
        childEditor.value?.focusPanel()
      })
    } else if (!next && prev) {
      restoreFocus()
    }
  },
  { flush: 'post' },
)

function canChangePanel() {
  if (childEditor.value?.isPending) return false
  return childEditor.value?.confirmDiscard() ?? true
}

onBeforeRouteUpdate((to, from) => {
  const fromPanel = parseChildPanelQuery(from.query)
  const toPanel = parseChildPanelQuery(to.query)
  const panelChanged =
    fromPanel?.mode !== toPanel?.mode || fromPanel?.id !== toPanel?.id
  return !panelChanged || canChangePanel()
})

onBeforeRouteLeave(() => !auth.actor || canChangePanel())

async function closePanel() {
  await router.push(panelTarget(null))
}

async function openEditFromDetail(id: number) {
  await router.push(panelTarget({ mode: 'edit', id }))
}

function handleSaved(child: Child) {
  notice.value = 'Data anak disimpan.'
  void router.replace(panelTarget({ mode: 'detail', id: child.id }))
  void load()
}

function handleDeleted() {
  notice.value = 'Data anak dihapus.'
  void router.replace(panelTarget(null))
  void load()
}

function onPanelKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  const activeDialog = document.querySelector('dialog[open]')
  if (activeDialog) return
  event.stopPropagation()
  void closePanel()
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
      <RouterLink
        ref="addTrigger"
        class="button primary"
        :to="panelTarget({ mode: 'add' })"
        @click="rememberTrigger"
        ><Plus :size="18" />Tambah anak</RouterLink
      >
    </header>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <div
      class="children-layout"
      :data-panel-open="Boolean(panelState)"
    >
      <div class="children-list-column">
        <div class="panel record-panel" :class="{ compact }">
          <form class="toolbar" @submit.prevent="apply">
            <label class="search-field"
              >Cari data anak<span
                ><Search :size="17" aria-hidden="true" /><input
                  v-model="search"
                  placeholder="Nama, orang tua, NIK"
                  maxlength="200" /></span
            ></label>
            <label
              >RW<select
                v-model="rw"
                :disabled="Boolean(auth.actor?.rw_scope)"
                @change="onRwChange"
              >
                <option value="">Semua RW</option>
                <option
                  v-for="district in 12"
                  :key="district"
                  :value="district"
                >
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
              ><a :href="'/api/v1/excel/children/export?' + filters"
                >Ekspor hasil</a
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
                  <th scope="col" class="record-extra">No.</th>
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
                    :class="{
                      'record-extra': ['gender', 'date_of_birth', 'rt'].includes(key),
                      'record-parent': key === 'parent_name',
                    }"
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
                <tr
                  v-for="(row, index) in result.data"
                  :key="row.id"
                  :class="{
                    'child-row-active': panelState?.id === row.id,
                  }"
                >
                  <td class="record-extra">
                    {{
                      (result.pagination.page - 1) *
                        result.pagination.page_size +
                      index +
                      1
                    }}
                  </td>
                  <th scope="row">
                    <RouterLink
                      :to="panelTarget({ mode: 'detail', id: row.id })"
                      @click="rememberTrigger"
                      >{{ row.name }}</RouterLink
                    >
                  </th>
                  <td class="record-parent">{{ row.parent_name }}</td>
                  <td class="record-extra">{{ row.gender }}</td>
                  <td class="record-extra">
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
                  <td class="record-extra">{{ row.rt ?? '—' }}</td>
                  <td>{{ row.rw }}</td>
                  <td>
                    <RouterLink
                      class="row-action"
                      :to="panelTarget({ mode: 'edit', id: row.id })"
                      :aria-label="'Edit ' + row.name"
                      @click="rememberTrigger"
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
            <RouterLink
              v-else
              class="button"
              :to="panelTarget({ mode: 'add' })"
              @click="rememberTrigger"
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
      </div>

      <aside
        v-if="panelState"
        class="child-side-panel"
        aria-label="Panel data anak"
        @keydown="onPanelKeydown"
      >
        <ChildForm
          ref="childEditor"
          :embedded="true"
          :mode="panelState.mode"
          :child-id="panelState.id"
          :default-rw="rw || null"
          @cancel="closePanel"
          @edit="openEditFromDetail"
          @saved="handleSaved"
          @deleted="handleDeleted"
        />
      </aside>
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
