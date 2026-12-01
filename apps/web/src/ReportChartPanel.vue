<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import LoadingStatus from './LoadingStatus.vue'
import { useScrollReveal } from './useScrollReveal'

export interface ChartDatum {
  key: string | number
  label: string
  total: number
  ariaLabel: string
}

const props = defineProps<{
  id: string
  title: string
  subtitle: string
  unitLabel: string
  items: ChartDatum[]
  referenceDate?: string
  total?: number
  pending: boolean
  error: string
  tableCaption: string
  tinted?: boolean
  scrollReveal?: boolean
}>()

const emit = defineEmits<{
  retry: []
}>()

const number = new Intl.NumberFormat('id-ID')
const activeKey = ref<string | number | null>(null)
const showTable = ref(false)

watch(
  () => props.items,
  (list) => {
    if (!list.length) {
      activeKey.value = null
      return
    }
    if (!list.some((item) => item.key === activeKey.value)) {
      activeKey.value = null
    }
  },
)

const maxVal = computed(() => Math.max(1, ...props.items.map((item) => item.total)))
const sumTotal = computed(() =>
  props.total ?? props.items.reduce((acc, item) => acc + item.total, 0),
)

const activeItem = computed(
  () => props.items.find((item) => item.key === activeKey.value) ?? null,
)

function barScale(value: number) {
  if (value <= 0) return 0
  return Math.max(0.03, value / maxVal.value)
}

function sharePercent(value: number) {
  if (!sumTotal.value) return '0%'
  return ((100 * value) / sumTotal.value).toFixed(1).replace('.', ',') + '%'
}
const panelEl = ref<HTMLElement | null>(null)
useScrollReveal(panelEl, { enabled: Boolean(props.scrollReveal), threshold: 0.06 })

const hasSettledChart = ref(false)
let settleTimer: ReturnType<typeof setTimeout> | undefined

watch(
  () => props.items.length > 0 && !props.error,
  (ready) => {
    if (ready && !hasSettledChart.value && !settleTimer) {
      settleTimer = setTimeout(() => {
        hasSettledChart.value = true
      }, 260)
    }
  },
  { immediate: true },
)

onUnmounted(() => {
  if (settleTimer) clearTimeout(settleTimer)
})
</script>

<template>
  <article
    :id="id"
    ref="panelEl"
    class="panel report-section-panel"
    :class="{ 'report-section-panel--tinted': tinted }"
    :data-scroll-reveal="scrollReveal ? 'true' : undefined"
    :aria-labelledby="id + '-title'"
  >
    <header class="report-section-head">
      <div>
        <h2 :id="id + '-title'">{{ title }}</h2>
        <p>{{ subtitle }}</p>
      </div>
      <span v-if="referenceDate" class="muted">Per {{ referenceDate }}</span>
    </header>

    <slot name="controls" />

    <div v-if="error" class="report-error-box" role="alert">
      <span>{{ error }}</span>
      <button type="button" class="quiet" @click="emit('retry')">Coba lagi</button>
    </div>

    <LoadingStatus
      v-if="pending"
      :label="'Memuat ' + title.toLowerCase()"
      :inline="items.length > 0"
    />

    <template v-if="!error && (items.length > 0 || !pending)">
      <div v-if="!items.length || sumTotal === 0" class="empty">
        <h3>Belum ada data pada cakupan ini</h3>
        <p>Ubah tanggal acuan atau wilayah untuk melihat grafik.</p>
      </div>

      <div v-else class="report-chart-wrap">
        <div class="report-chart-readout" aria-live="polite">
          <span v-if="activeItem">
            <strong>{{ activeItem.ariaLabel }}</strong>
            ({{ sharePercent(activeItem.total) }})
          </span>
          <span v-else>
            Total <strong>{{ number.format(sumTotal) }}</strong> anak · pilih batang untuk detail
          </span>
        </div>

        <p v-if="id === 'distribusi-usia' && items.length > 5" class="report-chart-scroll-hint">
          Geser grafik untuk melihat usia lainnya.
        </p>
        <div
          class="report-vchart"
          role="group"
          :aria-label="title"
          :data-settled="hasSettledChart ? 'true' : undefined"
        >
          <button
            v-for="item in items"
            :key="item.key"
            type="button"
            class="report-vchart-col"
            :class="{ 'is-active': activeKey === item.key }"
            :aria-label="item.ariaLabel + ' (' + sharePercent(item.total) + ')'"
            @mouseenter="activeKey = item.key"
            @focus="activeKey = item.key"
            @click="activeKey = item.key"
          >
            <span class="report-vchart-val">{{ item.total }}</span>
            <span class="report-vchart-track" aria-hidden="true">
              <span
                class="report-vchart-bar"
                :style="{ '--bar-scale': barScale(item.total) }"
              ></span>
            </span>
            <span class="report-vchart-label">{{ item.label }}</span>
          </button>
        </div>

        <div class="report-table-toggle">
          <button
            type="button"
            class="quiet"
            :aria-expanded="showTable"
            @click="showTable = !showTable"
          >
            {{ showTable ? 'Sembunyikan tabel data' : 'Lihat tabel data' }}
          </button>
        </div>

        <div
          v-if="showTable"
          class="table-scroll"
          role="region"
          :aria-label="tableCaption"
          tabindex="0"
        >
          <table>
            <thead>
              <tr>
                <th scope="col">{{ unitLabel }}</th>
                <th scope="col">Jumlah anak</th>
                <th scope="col">Proporsi</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in items" :key="item.key">
                <th scope="row">{{ item.label }}</th>
                <td>{{ number.format(item.total) }}</td>
                <td>{{ sharePercent(item.total) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </article>
</template>
