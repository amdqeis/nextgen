<script setup lang="ts">
import { ArrowRight, House } from 'lucide-vue-next'
import './landing.css'

defineProps<{ mode: 'landing' | 'login'; locked?: boolean }>()
</script>

<template>
  <header class="public-header">
    <div class="public-wrap public-header-row">
      <RouterLink to="/" class="public-brand" aria-label="PAAREDI, beranda" :aria-disabled="locked || undefined">
        <span class="public-mark"><House :size="18" aria-hidden="true" /></span>
        <span class="wordmark">PAAREDI</span>
      </RouterLink>
      <nav aria-label="Navigasi portal">
        <RouterLink v-if="mode === 'landing'" to="/login" class="public-text-link">
          Masuk <ArrowRight :size="16" aria-hidden="true" />
        </RouterLink>
        <RouterLink v-else to="/" class="public-text-link" :aria-disabled="locked || undefined">Kembali ke beranda</RouterLink>
      </nav>
    </div>
  </header>
</template>
