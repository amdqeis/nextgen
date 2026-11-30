<script setup lang="ts">
import { ArrowRight } from 'lucide-vue-next'
import { ref } from 'vue'
import './landing.css'
import './landing-home.css'
import community from './assets/paaredi-community.svg'
import paarediMark from './assets/paaredi-mark.svg'
import neighborhood from './assets/paaredi-neighborhood.webp'
import { useScrollReveal } from './useScrollReveal'

const touchPressed = ref(false)
const scopeCopyEl = ref<HTMLElement | null>(null)
const pillarEls = ref<HTMLElement[]>([])
const runwayEl = ref<HTMLElement | null>(null)

useScrollReveal(scopeCopyEl)
useScrollReveal(pillarEls)
useScrollReveal(runwayEl)

const scopes = [
  {
    title: 'Isi data anak dan keluarga',
    detail: 'Catat identitas anak, nama orang tua, serta alamat RT dan RW tempat tinggalnya.',
  },
  {
    title: 'Cek status dokumen',
    detail: 'Pantau kelengkapan Akta Kelahiran, KIA, dan KTP untuk setiap anak.',
  },
  {
    title: 'Rekap usia dan KB per RW',
    detail: 'Pilih tanggal acuan untuk melihat rekap kelompok usia dan data KB, lalu unduh laporan wilayah.',
  },
] as const
</script>

<template>
  <div class="public-page landing-home">
    <header class="public-header landing-header">
      <div class="public-wrap public-header-row">
        <RouterLink to="/" class="public-brand landing-brand" aria-label="PAAREDI, beranda">
          <span class="landing-mark" aria-hidden="true">
            <img :src="paarediMark" alt="" width="34" height="34" />
          </span>
          <span class="wordmark">PAAREDI</span>
        </RouterLink>

        <nav aria-label="Navigasi portal">
          <RouterLink
            to="/login"
            class="public-text-link landing-masuk"
            :data-touch-pressed="touchPressed || undefined"
            @pointerdown="touchPressed = $event.pointerType === 'touch'"
            @pointerup="touchPressed = false"
            @pointercancel="touchPressed = false"
          >
            <span class="landing-masuk-label">Masuk</span>
            <ArrowRight :size="16" aria-hidden="true" />
          </RouterLink>
        </nav>
      </div>
    </header>

    <main class="landing-main">
      <section class="landing-hero-band" aria-labelledby="portal-title">
        <div class="landing-hero-backdrop" aria-hidden="true">
          <img
            class="landing-hero-photo"
            :src="neighborhood"
            alt=""
            width="2040"
            height="680"
            fetchpriority="high"
          />
          <div class="landing-hero-scrim"></div>
        </div>

        <div class="public-wrap landing-hero-inner">
          <div class="landing-hero-copy">
            <p class="landing-eyebrow public-reveal">Portal petugas RW dan kelurahan</p>
            <h1 id="portal-title" class="public-reveal">
              Pendataan anak <em>dekat dengan warga.</em>
            </h1>
            <p class="landing-hero-lead public-reveal public-reveal-copy">
              PAAREDI membantu petugas RW dan kelurahan mencatat data anak, memeriksa kelengkapan
              dokumen, dan menyiapkan rekap wilayah.
            </p>
            <div class="landing-hero-actions public-reveal public-reveal-action">
              <RouterLink to="/login" class="button public-primary">
                Masuk ke portal <ArrowRight :size="18" aria-hidden="true" />
              </RouterLink>
            </div>
          </div>
        </div>
      </section>

      <section class="public-wrap landing-scope" aria-labelledby="scope-title">
        <div ref="scopeCopyEl" class="landing-scope-copy" data-scroll-reveal="true">
          <h2 id="scope-title">Catatan wilayah dalam satu tempat</h2>
          <p class="landing-scope-intro">
            Petugas RW mengelola catatan di wilayahnya sendiri. Admin kelurahan dapat melihat
            rekap lintas RW.
          </p>

          <ul class="landing-pillars">
            <li
              v-for="(item, index) in scopes"
              :key="item.title"
              ref="pillarEls"
              class="landing-pillar"
              data-scroll-reveal="true"
              :style="{ '--reveal-delay': `${index * 45}ms` }"
            >
              <h3>{{ item.title }}</h3>
              <p>{{ item.detail }}</p>
            </li>
          </ul>
        </div>

        <div ref="runwayEl" class="landing-runway" data-scroll-reveal="true">
          <div class="landing-runway-stage">
            <div class="landing-parallax-back" aria-hidden="true"></div>
            <img
              class="landing-parallax-art"
              :src="community"
              alt="Ilustrasi ibu mendampingi anak saat kader mengukur tinggi badan."
              width="640"
              height="454"
              loading="lazy"
              decoding="async"
            />
          </div>
        </div>
      </section>
    </main>

    <footer class="public-wrap public-footer">
      <span>PAAREDI</span>
      <span>Portal petugas RW dan kelurahan</span>
    </footer>
  </div>
</template>
