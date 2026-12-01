<script setup lang="ts">
import { ArrowRight } from 'lucide-vue-next'
import './landing.css'
import './landing-home.css'
import posyanduHero from './assets/paaredi-posyandu-hero.webp'
</script>

<template>
  <div class="public-page landing-home">
    <main>
      <div class="landing-scene">
        <div class="landing-backdrop" aria-hidden="true">
          <img
            class="landing-hero-art"
            :src="posyanduHero"
            alt=""
            width="1672"
            height="941"
            fetchpriority="high"
          />
          <div class="landing-scrim"></div>
        </div>

        <div class="public-wrap landing-stage">
          <section class="landing-centerpiece" aria-labelledby="portal-title">
            <h1 id="portal-title" class="public-reveal">
              Pendataan anak <em>untuk Posyandu.</em>
            </h1>
            <p class="landing-lead public-reveal public-reveal-copy">
              PAAREDI membantu petugas RW dan kelurahan mencatat data anak dan menyusun rekap wilayah.
            </p>
            <div class="landing-actions public-reveal public-reveal-action">
              <RouterLink to="/login" class="button public-primary landing-cta">
                Masuk <ArrowRight :size="18" aria-hidden="true" />
              </RouterLink>
            </div>
          </section>

          <div class="landing-bottom">
            <section
              class="landing-coverage public-reveal public-reveal-copy"
              aria-label="Cakupan wilayah"
            >
              <p class="landing-coverage-value">12 RW</p>
              <p class="landing-coverage-label">Cakupan pendataan</p>
            </section>

            <section
              class="landing-about public-reveal public-reveal-action"
              aria-label="Tentang platform"
            >
              <h2 class="landing-about-title">Dokumen dan rekap</h2>
              <p class="landing-about-copy">
                Pantau kelengkapan akta, KIA, dan KTP, serta lihat rekap usia dan KB per RW.
              </p>
            </section>
          </div>
        </div>
      </div>

      <section class="landing-story" aria-labelledby="landing-story-title">
        <div class="public-wrap landing-story-layout">
          <div class="landing-story-copy">
            <h2 id="landing-story-title">Dari Posyandu ke rekap wilayah.</h2>
            <p>
              Catatan tiap anak membantu petugas menyiapkan rekap sesuai wilayah dan tanggal acuan.
            </p>
            <dl class="landing-story-roles">
              <div>
                <dt>Petugas RW</dt>
                <dd>Mengelola catatan anak dan kelengkapan dokumen di wilayahnya.</dd>
              </div>
              <div>
                <dt>Admin kelurahan</dt>
                <dd>Melihat rekap usia dan data KB lintas RW.</dd>
              </div>
            </dl>
          </div>

          <div class="landing-story-frame" aria-hidden="true">
            <img
              class="landing-story-art"
              :src="posyanduHero"
              alt=""
              width="1672"
              height="941"
              loading="lazy"
              decoding="async"
            />
          </div>
        </div>
      </section>
    </main>
  </div>
</template>
