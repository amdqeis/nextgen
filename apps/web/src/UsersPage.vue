<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { api, auth, errorText, type Actor, type Page, write } from './api'
import LoadingStatus from './LoadingStatus.vue'

const roles = computed(() => [
  'USER',
  ...Array.from({ length: 12 }, (_, i) => 'RW' + (i + 1)),
  ...(auth.actor?.role === 'SUPERADMIN' ? ['ADMIN', 'SUPERADMIN'] : []),
])
const records = ref<Page<Actor>>()
const dialog = ref<HTMLDialogElement>()
const editor = ref<Actor>()
let lastTrigger: HTMLElement | null = null
const creating = ref(false)
const confirmation = ref(false)
const pending = ref(false)
const loading = ref(false)
const error = ref('')
const formError = ref('')
const search = ref('')
const submitted = ref('')
const roleFilter = ref('')
const form = reactive({
  username: '',
  email: '',
  role: 'USER',
  temporary_password: '',
})
async function load(page = 1) {
  loading.value = true
  error.value = ''
  const query = new URLSearchParams({
    page: String(page),
    search: submitted.value,
  })
  if (roleFilter.value) query.set('role', roleFilter.value)
  try {
    records.value = await api<Page<Actor>>('/users?' + query)
  } catch (reason) {
    error.value = errorText(reason)
  } finally {
    loading.value = false
  }
}
function searchAccounts() {
  submitted.value = search.value.trim()
  void load()
}
onMounted(() => void load())
function open(row?: Actor) {
  lastTrigger =
    document.activeElement instanceof HTMLElement ? document.activeElement : null
  editor.value = row
  creating.value = !row
  confirmation.value = false
  formError.value = ''
  Object.assign(form, {
    username: row?.username ?? '',
    email: row?.email ?? '',
    role: row?.role ?? 'USER',
    temporary_password: '',
  })
  dialog.value?.showModal()
}
function onDialogClose() {
  form.temporary_password = ''
  confirmation.value = false
  formError.value = ''
  if (
    lastTrigger?.isConnected &&
    (document.activeElement === document.body || !document.activeElement)
  ) {
    lastTrigger.focus()
  }
  lastTrigger = null
}
function onDialogBackdropClick(event: MouseEvent) {
  if (!pending.value && event.target === dialog.value) dialog.value?.close()
}
async function submit(operation: 'create' | 'role' | 'reset' | 'delete') {
  if (pending.value) return
  pending.value = true
  formError.value = ''
  const path = '/users/' + editor.value?.uid
  try {
    if (operation === 'create') await api('/users', write('POST', form))
    if (operation === 'role')
      await api(path + '/role', write('PATCH', { role: form.role }))
    if (operation === 'reset')
      await api(
        path + '/temporary-password',
        write('POST', { temporary_password: form.temporary_password }),
      )
    if (operation === 'delete') await api(path, write('DELETE'))
    form.temporary_password = ''
    dialog.value?.close()
    await load()
  } catch (reason) {
    formError.value = errorText(reason)
  } finally {
    pending.value = false
  }
}
</script>
<template>
  <section>
    <header class="page-heading">
      <div>
        <h1>Akun petugas</h1>
        <p>Atur penugasan wilayah dan akses akun.</p>
      </div>
      <button class="primary" @click="open()">Tambah akun</button>
    </header>
    <article class="panel">
      <form
        class="toolbar"
        @submit.prevent="searchAccounts"
      >
        <label
          >Cari akun<input
            v-model="search"
            placeholder="Username atau email"
            maxlength="100"
        /></label>
        <label
          >Peran<select v-model="roleFilter" @change="load()">
            <option value="">Semua peran</option>
            <option v-for="role in roles" :key="role">{{ role }}</option>
          </select></label
        >
        <button>Cari</button>
      </form>
      <p v-if="error" role="alert" class="error">
        {{ error }} <button @click="load()">Coba lagi</button>
      </p>
      <LoadingStatus
        v-if="loading"
        label="Memuat akun petugas"
        :inline="Boolean(records)"
      />
      <div
        v-if="records?.data.length"
        class="table-scroll"
        role="region"
        aria-label="Tabel akun"
        tabindex="0"
      >
        <table>
          <thead>
            <tr>
              <th scope="col">Username</th>
              <th scope="col">Email</th>
              <th scope="col">Peran</th>
              <th scope="col">Tindakan</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in records.data" :key="row.uid">
              <th scope="row">{{ row.username }}</th>
              <td>{{ row.email || '—' }}</td>
              <td>{{ row.role }}</td>
              <td>
                <button
                  class="quiet"
                  :aria-label="'Kelola akun ' + row.username"
                  @click="open(row)"
                >
                  Kelola
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else-if="records && !loading" class="empty">
        <h2>Tidak ada akun yang sesuai</h2>
        <p>Ubah pencarian atau filter peran.</p>
      </div>
      <div
        v-if="records && records.pagination.total_pages > 1"
        class="pagination"
      >
        <button
          :disabled="records.pagination.page <= 1 || loading"
          @click="load(records.pagination.page - 1)"
        >
          Sebelumnya
        </button>
        <span
          >{{ records.pagination.page }} /
          {{ records.pagination.total_pages }}</span
        >
        <button
          :disabled="
            records.pagination.page >= records.pagination.total_pages || loading
          "
          @click="load(records.pagination.page + 1)"
        >
          Berikutnya
        </button>
      </div>
    </article>
    <dialog
      ref="dialog"
      aria-labelledby="account-editor"
      @cancel="pending && $event.preventDefault()"
      @click="onDialogBackdropClick"
      @close="onDialogClose"
    >
      <h2 id="account-editor">
        {{
          creating ? 'Tambah akun petugas' : 'Kelola akun ' + editor?.username
        }}
      </h2>
      <p v-if="formError" class="error" role="alert">{{ formError }}</p>
      <form
        class="stack"
        @submit.prevent="submit(creating ? 'create' : 'role')"
      >
        <label v-if="creating"
          >Username<input v-model="form.username" required maxlength="20"
        /></label>
        <label v-if="creating"
          >Email<input
            v-model="form.email"
            type="email"
            required
            maxlength="50"
        /></label>
        <label
          >Peran<select v-model="form.role">
            <option v-for="role in roles" :key="role">{{ role }}</option>
          </select></label
        >
        <label v-if="creating"
          >Password sementara<input
            v-model="form.temporary_password"
            type="password"
            autocomplete="new-password"
            minlength="12"
            required
        /></label>
        <button class="primary" :disabled="pending">
          {{ creating ? 'Buat akun' : 'Simpan peran' }}
        </button>
      </form>
      <form
        v-if="!creating && editor?.uid !== auth.actor?.uid"
        class="stack separate"
        @submit.prevent="submit('reset')"
      >
        <label
          >Password sementara baru<input
            v-model="form.temporary_password"
            type="password"
            autocomplete="new-password"
            minlength="12"
            required
        /></label>
        <button :disabled="pending">Ganti password sementara</button>
      </form>
      <div class="actions">
        <button :disabled="pending" @click="dialog?.close()">Tutup</button>
        <button
          v-if="!creating && editor?.uid !== auth.actor?.uid"
          class="danger"
          :disabled="pending"
          @click="confirmation ? submit('delete') : (confirmation = true)"
        >
          {{ confirmation ? 'Konfirmasi hapus akun' : 'Hapus akun' }}
        </button>
      </div>
    </dialog>
  </section>
</template>
