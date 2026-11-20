<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { api, errorText, write } from './api'
import type { components } from './api-schema'
import LoadingStatus from './LoadingStatus.vue'

type Kind = 'import' | 'children' | 'users'
type Preview = components['schemas']['WorkbookPreview']
const props = defineProps<{ kind: Kind }>()
const emit = defineEmits<{ done: [count: number] }>()
const file = ref<File>()
const preview = ref<Preview>()
const input = ref<HTMLInputElement>()
const acknowledgement = ref(false)
const confirmation = ref('')
const password = ref('')
const pending = ref<'preview' | 'commit'>()
const error = ref('')
const notice = ref('')
const expected = computed(() =>
  props.kind === 'children' ? 'GANTI DATA ANAK' : 'GANTI DATA AKUN',
)
const endpoint = computed(() =>
  props.kind === 'import' ? '/excel/imports' : '/restores/' + props.kind,
)
function clear() {
  preview.value = undefined
  error.value = ''
  notice.value = ''
  acknowledgement.value = false
  confirmation.value = ''
  password.value = ''
}
watch(
  () => props.kind,
  () => {
    clear()
    file.value = undefined
    if (input.value) input.value.value = ''
  },
)
function select(event: Event) {
  clear()
  file.value = (event.target as HTMLInputElement).files?.[0]
}
async function inspect() {
  if (pending.value || !file.value) return
  clear()
  if (
    !file.value.name.toLowerCase().endsWith('.xlsx') ||
    file.value.size > 25 * 1024 * 1024
  ) {
    error.value = 'Pilih workbook .xlsx dengan ukuran maksimal 25 MiB.'
    return
  }
  pending.value = 'preview'
  const body = new FormData()
  body.set('file', file.value)
  try {
    preview.value = (
      await api<{ data: Preview }>(endpoint.value + '/preview', {
        method: 'POST',
        body,
      })
    ).data
  } catch (reason) {
    error.value = errorText(reason)
  } finally {
    pending.value = undefined
  }
}
async function commit() {
  if (pending.value || !preview.value?.can_commit) return
  pending.value = 'commit'
  error.value = ''
  try {
    const data =
      props.kind === 'import'
        ? { acknowledge_duplicates: acknowledgement.value }
        : { current_password: password.value, confirmation: confirmation.value }
    const result = await api<{ data: { count: number } }>(
      endpoint.value + '/' + preview.value.preview_id + '/commit',
      write('POST', data),
    )
    clear()
    file.value = undefined
    if (input.value) input.value.value = ''
    notice.value = `${result.data.count} catatan berhasil ${props.kind === 'import' ? 'ditambahkan' : 'dipulihkan'}.`
    emit('done', result.data.count)
  } catch (reason) {
    error.value = errorText(reason)
  } finally {
    pending.value = undefined
    password.value = ''
  }
}
</script>
<template>
  <div class="stack">
    <form class="stack" @submit.prevent="inspect">
      <label
        >Workbook Excel<input
          ref="input"
          type="file"
          accept=".xlsx"
          :disabled="Boolean(pending)"
          required
          @change="select"
      /></label>
      <button :disabled="Boolean(pending) || !file">Periksa workbook</button>
    </form>
    <LoadingStatus
      v-if="pending"
      :label="
        pending === 'preview' ? 'Memeriksa workbook' : 'Menerapkan perubahan'
      "
      :inline="true"
    />
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <div v-if="preview" class="stack">
      <p>
        {{ preview.row_count }} catatan valid ·
        {{ preview.error_count }} kesalahan ·
        {{ preview.warning_count }} peringatan
      </p>
      <p v-if="preview.current_count !== null">
        Data saat ini ({{ preview.current_count }} catatan) akan diganti.
      </p>
      <ul
        v-if="preview.errors.length || preview.warnings.length"
        class="issues"
      >
        <li
          v-for="(issue, index) in [...preview.errors, ...preview.warnings]"
          :key="index"
        >
          Baris {{ issue.row }}, {{ issue.field }} — {{ issue.message }}
        </li>
      </ul>
      <form v-if="preview.can_commit" class="stack" @submit.prevent="commit">
        <label
          v-if="preview.requires_duplicate_acknowledgement"
          class="checkbox"
          ><input v-model="acknowledgement" type="checkbox" required />Saya
          setuju menambahkan baris dengan NIK duplikat.</label
        >
        <template v-if="kind !== 'import'">
          <label
            >Konfirmasi dengan mengetik {{ expected
            }}<input v-model="confirmation" required
          /></label>
          <label
            >Password saat ini<input
              v-model="password"
              type="password"
              autocomplete="current-password"
              required
          /></label>
        </template>
        <button
          :class="kind === 'import' ? 'primary' : 'danger'"
          :disabled="
            Boolean(pending) ||
            (preview.requires_duplicate_acknowledgement && !acknowledgement) ||
            (kind !== 'import' && confirmation !== expected)
          "
        >
          {{ kind === 'import' ? 'Tambahkan data' : 'Ganti dataset' }}
        </button>
      </form>
    </div>
  </div>
</template>
