<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

defineProps<{ label: string; inline?: boolean }>()
const visible = ref(false)
const slow = ref(false)
let reveal: ReturnType<typeof setTimeout>
let stop: ReturnType<typeof setTimeout>
onMounted(() => {
  reveal = setTimeout(() => {
    visible.value = true
  }, 150)
  stop = setTimeout(() => {
    slow.value = true
  }, 8000)
})
onUnmounted(() => {
  clearTimeout(reveal)
  clearTimeout(stop)
})
</script>
<template>
  <div class="load-status" :class="{ inline, visible }">
    <p role="status" :class="visible ? '' : 'sr-only'">
      {{ slow ? 'Permintaan masih diproses. Mohon tunggu.' : label }}
    </p>
    <div
      v-if="visible && !inline"
      class="skeleton"
      :class="{ static: slow }"
      aria-hidden="true"
    >
      <span v-for="row in 4" :key="row"></span>
    </div>
  </div>
</template>
