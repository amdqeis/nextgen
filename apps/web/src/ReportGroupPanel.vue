<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { FileSpreadsheet, X } from 'lucide-vue-next'
import { api, errorText, type Child, type Page } from './api'
import type { components } from './api-schema'
import LoadingStatus from './LoadingStatus.vue'
import { useScrollReveal } from './useScrollReveal'

type ReportGroup = components['schemas']['ReportGroup']

interface ReportData {
  reference_date: string
  rw: number | null
  groups: ReportGroup[]
  total: number
}

const props = defineProps<{
  id: string
  title: string
  subtitle: string
  kind: 'age-groups' | 'kb'
  groupLabel: string
  report?: ReportData
  pending: boolean
  error: string
  filtersQuery: string
  scrollReveal?: boolean | 'mobile'
}>()

const emit = defineEmits<{
  retry: []
}>()

const number = new Intl.NumberFormat('id-ID')
const group = ref('')
const gender = ref<'' | 'L' | 'P'>('')
const members = ref<Page<Child & { age_years: number }>>()
const memberPending = ref(false)
const memberError = ref('')
let memberRequest: AbortController | undefined

const reportIsCurrent = computed(() => {
  if (!props.report) return false
  const query = new URLSearchParams(props.filtersQuery)
  return props.report.reference_date === query.get('reference_date')
    && String(props.report.rw ?? '') === (query.get('rw') ?? '')
})
const reportActionsReady = computed(() => reportIsCurrent.value && !props.pending && !props.error)

function closeDrilldown() {
  memberRequest?.abort()
  group.value = ''
  gender.value = ''
  members.value = undefined
  memberError.value = ''
  memberPending.value = false
}

async function loadMembers(selected: string, page = 1, selectedGender: '' | 'L' | 'P' = '') {
  if (!reportActionsReady.value) return
  memberRequest?.abort()
  const current = new AbortController()
  memberRequest = current
  group.value = selected
  gender.value = selectedGender
  members.value = undefined
  memberError.value = ''
  memberPending.value = true

  const query = new URLSearchParams(props.filtersQuery)
  query.set('group', selected)
  query.set('page', String(page))
  if (selectedGender) query.set('gender', selectedGender)

  try {
    const result = await api<Page<Child & { age_years: number }>>(
      `/reports/${props.kind}/members?${query.toString()}`,
      { signal: current.signal },
    )
    if (!current.signal.aborted) members.value = result
  } catch (reason) {
    if (!current.signal.aborted) memberError.value = errorText(reason)
  } finally {
    if (!current.signal.aborted) memberPending.value = false
  }
}

watch(
  () => [props.filtersQuery, props.report?.reference_date],
  () => {
    closeDrilldown()
  },
)

const panelEl = ref<HTMLElement | null>(null)
useScrollReveal(panelEl, { enabled: Boolean(props.scrollReveal), threshold: 0.06 })

onUnmounted(() => {
  memberRequest?.abort()
})
</script>

<template>
  <article
    :id="id"
    ref="panelEl"
    class="panel report-section-panel report-group-panel"
    :data-scroll-reveal="scrollReveal === 'mobile' ? 'mobile' : scrollReveal ? 'true' : undefined"
    :aria-labelledby="id + '-title'"
  >
    <header class="report-section-head">
      <div>
        <h2 :id="id + '-title'">{{ title }}</h2>
        <p>{{ subtitle }}</p>
      </div>
      <div class="report-section-actions">
        <a
          v-if="reportActionsReady"
          class="button"
          :href="'/api/v1/excel/reports/' + kind + '?' + filtersQuery"
        >
          <FileSpreadsheet :size="16" aria-hidden="true" />
          Unduh Excel
        </a>
      </div>
    </header>

    <div v-if="error" class="report-error-box" role="alert">
      <span>{{ error }}</span>
      <button type="button" class="quiet" @click="emit('retry')">Coba lagi</button>
    </div>

    <LoadingStatus
      v-if="pending"
      :label="'Memuat ' + title.toLowerCase()"
      :inline="Boolean(report)"
    />

    <template v-if="report">
      <div class="report-meta-strip">
        <strong>{{ number.format(report.total) }} anak</strong>
        <span class="muted">
          <template v-if="!reportIsCurrent">Hasil terakhir · </template>
          {{ report.rw ? 'RW ' + report.rw : 'Semua RW' }} · {{ report.reference_date }}
        </span>
      </div>

      <div v-if="!report.total" class="empty">
        <h3>Belum ada data pada cakupan ini</h3>
        <p>Ubah tanggal acuan atau wilayah untuk melihat hasil lain.</p>
      </div>

      <div
        class="table-scroll"
        role="region"
        :aria-label="'Tabel ' + title.toLowerCase()"
        tabindex="0"
      >
        <table>
          <thead>
            <tr>
              <th scope="col">{{ groupLabel }}</th>
              <th scope="col">Laki-laki</th>
              <th scope="col">Perempuan</th>
              <th scope="col">Jumlah</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="item in report.groups"
              :key="item.group"
              :class="{ 'report-row-active': group === item.group }"
            >
              <th scope="row">
                <button
                  v-if="item.total"
                  type="button"
                  :disabled="!reportActionsReady"
                  class="quiet"
                  :aria-expanded="group === item.group && gender === ''"
                  @click="loadMembers(item.group)"
                >
                  {{ item.group }}
                </button>
                <span v-else>{{ item.group }}</span>
              </th>
              <td>
                <button
                  v-if="item.count_l"
                  type="button"
                  :disabled="!reportActionsReady"
                  class="quiet"
                  :aria-label="'Laki-laki kelompok ' + item.group"
                  :aria-expanded="group === item.group && gender === 'L'"
                  @click="loadMembers(item.group, 1, 'L')"
                >
                  {{ number.format(item.count_l) }}
                </button>
                <span v-else>0</span>
              </td>
              <td>
                <button
                  v-if="item.count_p"
                  type="button"
                  :disabled="!reportActionsReady"
                  class="quiet"
                  :aria-label="'Perempuan kelompok ' + item.group"
                  :aria-expanded="group === item.group && gender === 'P'"
                  @click="loadMembers(item.group, 1, 'P')"
                >
                  {{ number.format(item.count_p) }}
                </button>
                <span v-else>0</span>
              </td>
              <td>{{ number.format(item.total) }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <section v-if="group" class="report-drilldown" :aria-label="'Daftar anggota ' + group">
        <div class="report-drilldown-head">
          <h3>
            {{
              gender === 'L'
                ? 'Laki-laki'
                : gender === 'P'
                  ? 'Perempuan'
                  : 'Anggota'
            }}
            kelompok {{ group }}
          </h3>
          <button type="button" class="quiet" @click="closeDrilldown">
            <X :size="15" aria-hidden="true" /> Tutup daftar
          </button>
        </div>

        <p v-if="memberError" class="error" role="alert">
          {{ memberError }}
          <button type="button" class="quiet" @click="loadMembers(group, 1, gender)">
            Coba lagi
          </button>
        </p>
        <LoadingStatus
          v-else-if="memberPending && !members"
          label="Memuat anggota kelompok"
          :inline="true"
        />

        <template v-if="members">
          <ul class="report-member-list">
            <li v-for="member in members.data" :key="member.id">
              <RouterLink :to="'/data-anak/' + member.id">{{ member.name }}</RouterLink>
              <span class="muted">RW {{ member.rw }} · {{ member.age_years }} tahun</span>
            </li>
          </ul>
          <div v-if="members.pagination.total_pages > 1" class="actions">
            <button
              type="button"
              :disabled="memberPending || members.pagination.page <= 1"
              @click="loadMembers(group, members.pagination.page - 1, gender)"
            >
              Sebelumnya
            </button>
            <span>{{ members.pagination.page }} / {{ members.pagination.total_pages }}</span>
            <button
              type="button"
              :disabled="memberPending || members.pagination.page >= members.pagination.total_pages"
              @click="loadMembers(group, members.pagination.page + 1, gender)"
            >
              Berikutnya
            </button>
          </div>
        </template>
      </section>
    </template>
  </article>
</template>
