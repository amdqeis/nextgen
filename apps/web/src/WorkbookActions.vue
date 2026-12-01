<script setup lang="ts">
import { Download, FileSpreadsheet, Upload } from 'lucide-vue-next'

withDefaults(
  defineProps<{
    exportHref: string
    templateHref?: string
    label?: string
  }>(),
  {
    templateHref: '/api/v1/excel/children/template',
    label: 'Data Excel',
  },
)

const emit = defineEmits<{
  import: []
}>()
</script>

<template>
  <div class="workbook-actions" role="group" :aria-label="label">
    <span class="workbook-actions-label">{{ label }}</span>
    <div class="workbook-actions-group">
      <button
        type="button"
        class="button workbook-action-btn workbook-action-btn-primary"
        @click="emit('import')"
      >
        <Upload :size="16" aria-hidden="true" />
        <span>Impor Excel</span>
      </button>
      <a class="button workbook-action-btn" :href="exportHref">
        <Download :size="16" aria-hidden="true" />
        <span>Ekspor hasil</span>
      </a>
      <a
        class="button workbook-action-btn workbook-action-btn-quiet"
        :href="templateHref"
        download
      >
        <FileSpreadsheet :size="16" aria-hidden="true" />
        <span>Template Excel</span>
      </a>
    </div>
  </div>
</template>
