<script setup lang="ts">
import { computed, ref } from 'vue'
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
  ageReport?: ReportData
  kbReport?: ReportData
  agePending: boolean
  kbPending: boolean
  ageError: string
  kbError: string
  scrollReveal?: boolean
}>()

const number = new Intl.NumberFormat('id-ID')

const maxAgeGroup = computed(() =>
  Math.max(1, ...(props.ageReport?.groups.map((g) => g.total) ?? [])),
)
const maxKbGroup = computed(() =>
  Math.max(1, ...(props.kbReport?.groups.map((g) => g.total) ?? [])),
)

function reportScope(report: ReportData) {
  return (report.rw ? 'RW ' + report.rw : 'Semua RW') + ' · ' + report.reference_date
}

function barScale(value: number, max: number) {
  return value / max
}
const panelEl = ref<HTMLElement | null>(null)
useScrollReveal(panelEl, { enabled: Boolean(props.scrollReveal), threshold: 0.06 })
</script>

<template>
  <article
    id="perbandingan-kelompok"
    ref="panelEl"
    class="panel report-section-panel report-section-panel--tinted"
    :data-scroll-reveal="scrollReveal ? 'true' : undefined"
    aria-labelledby="perbandingan-title"
  >
    <header class="report-section-head">
      <div>
        <h2 id="perbandingan-title">Perbandingan kelompok</h2>
        <p>Proporsi laki-laki dan perempuan pada kelompok usia dan KB.</p>
      </div>
    </header>

    <LoadingStatus
      v-if="(agePending && !ageReport) || (kbPending && !kbReport)"
      label="Memuat perbandingan kelompok"
      :inline="true"
    />

    <div
      v-if="ageReport?.total || kbReport?.total"
      class="report-compare-list"
    >
      <div class="report-compare-legend">
        <span><i class="report-legend-dot report-legend-dot--l" aria-hidden="true"></i>Laki-laki</span>
        <span><i class="report-legend-dot report-legend-dot--p" aria-hidden="true"></i>Perempuan</span>
      </div>

      <template v-if="ageReport?.total">
        <p class="report-compare-group-title">
          Kelompok usia
          <small v-if="agePending || ageError" class="muted">{{ reportScope(ageReport) }}</small>
        </p>
        <div
          v-for="item in ageReport.groups"
          :key="'age-' + item.group"
          class="report-compare-item"
        >
          <div class="report-compare-row-head">
            <span>{{ item.group }} tahun</span>
            <span class="muted">
              L {{ number.format(item.count_l) }} · P {{ number.format(item.count_p) }} ·
              <strong>{{ number.format(item.total) }}</strong>
            </span>
          </div>
          <div class="report-compare-track" aria-hidden="true">
            <span
              class="report-compare-seg report-compare-seg--l"
              :style="{ '--segment-scale': barScale(item.count_l, maxAgeGroup) }"
            ></span>
            <span
              class="report-compare-seg report-compare-seg--p"
              :style="{ '--segment-scale': barScale(item.total, maxAgeGroup) }"
            ></span>
          </div>
        </div>
      </template>

      <template v-if="kbReport?.total">
        <p class="report-compare-group-title">
          Kelompok KB
          <small v-if="kbPending || kbError" class="muted">{{ reportScope(kbReport) }}</small>
        </p>
        <div
          v-for="item in kbReport.groups"
          :key="'kb-' + item.group"
          class="report-compare-item"
        >
          <div class="report-compare-row-head">
            <span>{{ item.group }}</span>
            <span class="muted">
              L {{ number.format(item.count_l) }} · P {{ number.format(item.count_p) }} ·
              <strong>{{ number.format(item.total) }}</strong>
            </span>
          </div>
          <div class="report-compare-track" aria-hidden="true">
            <span
              class="report-compare-seg report-compare-seg--l"
              :style="{ '--segment-scale': barScale(item.count_l, maxKbGroup) }"
            ></span>
            <span
              class="report-compare-seg report-compare-seg--p"
              :style="{ '--segment-scale': barScale(item.total, maxKbGroup) }"
            ></span>
          </div>
        </div>
      </template>
    </div>

    <div v-else-if="!agePending && !kbPending && !ageError && !kbError" class="empty">
      <h3>Belum ada data perbandingan</h3>
      <p>Data kelompok usia dan KB masih kosong pada cakupan ini.</p>
    </div>
  </article>
</template>
