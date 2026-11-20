<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { api, errorText, type Page } from './api'
import LoadingStatus from './LoadingStatus.vue'
interface Entry {
  id: number
  actor_username: string
  actor_role: string
  operation: string
  happened_at: string
  object_id: number | null
}
const result = ref<Page<Entry>>()
const loading = ref(false)
const error = ref('')
const form = reactive({ actor: '', operation: '', from: '', to: '' })
let filters = new URLSearchParams()
async function load(page = 1) {
  if (loading.value) return
  loading.value = true
  error.value = ''
  const query = new URLSearchParams(filters)
  query.set('page', String(page))
  try {
    result.value = await api<Page<Entry>>('/audit-logs?' + query)
  } catch (reason) {
    error.value = errorText(reason)
  } finally {
    loading.value = false
  }
}
function search() {
  filters = new URLSearchParams()
  if (form.actor) filters.set('actor_uid', form.actor)
  if (form.operation.trim()) filters.set('operation', form.operation.trim())
  if (form.from)
    filters.set('from', new Date(form.from + 'T00:00:00+07:00').toISOString())
  if (form.to)
    filters.set('to', new Date(form.to + 'T23:59:59.999+07:00').toISOString())
  void load()
}
onMounted(() => void load())
</script>
<template>
  <section>
    <header class="page-heading">
      <div>
        <h1>Riwayat audit</h1>
        <p>Aktivitas perubahan data dan akun.</p>
      </div>
      <RouterLink class="button" to="/backup">Backup dan pemulihan</RouterLink>
    </header>
    <div class="panel">
      <form class="toolbar" @submit.prevent="search">
        <label
          >ID aktor<input v-model="form.actor" type="number" min="1"
        /></label>
        <label>Operasi<input v-model="form.operation" /></label
        ><label>Dari tanggal<input v-model="form.from" type="date" /></label>
        <label>Sampai tanggal<input v-model="form.to" type="date" /></label
        ><button :disabled="loading">Terapkan</button>
      </form>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <LoadingStatus
        v-if="loading"
        label="Memuat riwayat audit"
        :inline="Boolean(result)"
      />
      <div
        v-if="result?.data.length"
        class="table-scroll"
        role="region"
        aria-label="Riwayat perubahan"
        tabindex="0"
      >
        <table>
          <thead>
            <tr>
              <th scope="col">Waktu (WIB)</th>
              <th scope="col">Aktor</th>
              <th scope="col">Peran</th>
              <th scope="col">Operasi</th>
              <th scope="col">ID objek</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="entry in result.data" :key="entry.id">
              <td>
                {{
                  new Date(entry.happened_at).toLocaleString('id-ID', {
                    timeZone: 'Asia/Jakarta',
                  })
                }}
              </td>
              <th scope="row">{{ entry.actor_username }}</th>
              <td>{{ entry.actor_role }}</td>
              <td>{{ entry.operation }}</td>
              <td>{{ entry.object_id ?? '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else-if="result && !loading" class="empty">
        Tidak ada aktivitas yang cocok.
      </p>
      <div
        v-if="result && result.pagination.total_pages > 1"
        class="pagination"
      >
        <button
          :disabled="result.pagination.page <= 1 || loading"
          @click="load(result.pagination.page - 1)"
        >
          Sebelumnya
        </button>
        <span
          >{{ result.pagination.page }} /
          {{ result.pagination.total_pages }}</span
        ><button
          :disabled="
            result.pagination.page >= result.pagination.total_pages || loading
          "
          @click="load(result.pagination.page + 1)"
        >
          Berikutnya
        </button>
      </div>
    </div>
  </section>
</template>
