<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api, auth, errorText, write } from './api'
import WorkbookFlow from './WorkbookFlow.vue'
import LoadingStatus from './LoadingStatus.vue'

const router = useRouter()
const kind = ref<'children' | 'users'>('children')
const status = ref<Partial<Record<'children' | 'users', string>>>({})
const pending = ref(false)
const error = ref('')
const notice = ref('')
async function load() {
  try {
    status.value = (await api<{ data: typeof status.value }>('/backups')).data
  } catch (reason) {
    error.value = errorText(reason)
  }
}
onMounted(load)
async function download() {
  if (pending.value) return
  pending.value = true
  error.value = ''
  notice.value = ''
  try {
    const response = await fetch('/api/v1/backups/' + kind.value, {
      ...write('POST'),
      headers: { 'X-CSRF-Token': auth.csrf },
      cache: 'no-store',
    })
    if (!response.ok) {
      const result = await response.json().catch(() => null)
      throw new Error(result?.error?.message ?? 'Backup gagal. Coba lagi.')
    }
    const url = URL.createObjectURL(await response.blob())
    const link = document.createElement('a')
    link.href = url
    link.download =
      response.headers
        .get('content-disposition')
        ?.match(/filename="([^"]+)"/)?.[1] ?? 'Backup.xlsx'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
    notice.value = 'Backup selesai dibuat.'
    await load()
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : errorText(reason)
  } finally {
    pending.value = false
  }
}
async function restored() {
  if (kind.value === 'users') {
    auth.actor = null
    auth.csrf = ''
    await router.replace({ path: '/', query: { expired: '1' } })
  }
}
</script>
<template>
  <section>
    <header class="page-heading">
      <div>
        <h1>Backup dan pemulihan</h1>
        <p>Kelola salinan dataset lengkap PAAREDI.</p>
      </div>
      <RouterLink class="button" to="/audit-log">Lihat audit</RouterLink>
    </header>
    <div class="panel toolbar">
      <label
        >Dataset<select v-model="kind" :disabled="pending">
          <option value="children">Data anak</option>
          <option value="users">Akun petugas</option>
        </select></label
      >
    </div>
    <div class="dashboard-grid">
      <section class="panel metric-panel stack">
        <h2>Unduh backup</h2>
        <p>
          Terakhir berhasil:
          {{
            status[kind]
              ? new Date(status[kind]!).toLocaleString('id-ID', {
                  timeZone: 'Asia/Jakarta',
                }) + ' WIB'
              : 'Belum ada backup'
          }}
        </p>
        <p v-if="kind === 'users'">
          Backup akun berisi hash password. Simpan hanya di tempat yang
          berwenang.
        </p>
        <p v-if="error" role="alert" class="error">{{ error }}</p>
        <p v-if="notice" role="status" class="notice">{{ notice }}</p>
        <button class="primary" :disabled="pending" @click="download">
          {{ pending ? 'Menyiapkan…' : 'Unduh backup' }}
        </button>
        <LoadingStatus v-if="pending" label="Membuat backup" :inline="true" />
      </section>
      <section class="panel metric-panel stack">
        <h2>Pulihkan dataset</h2>
        <p>
          Pemulihan mengganti seluruh dataset. Periksa workbook dan jumlah
          catatan sebelum melanjutkan.
        </p>
        <WorkbookFlow :key="kind" :kind="kind" @done="restored" />
      </section>
    </div>
  </section>
</template>
