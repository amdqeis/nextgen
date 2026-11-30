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
const isEmptyWorkbook = computed(
  () =>
    props.kind === 'import' &&
    Boolean(preview.value) &&
    preview.value!.row_count === 0 &&
    preview.value!.errors.some((item) => item.field === 'workbook'),
)
const expiresLabel = computed(() => {
  if (!preview.value?.expires_at) return ''
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(new Date(preview.value.expires_at))
})

const errorNextStep = computed(() => {
  const msg = error.value.toLowerCase()
  if (!msg) return ''
  if (msg.includes('formula')) {
    return 'Langkah berikutnya: buka file di Excel, salin lalu tempel sebagai nilai (Paste Values) untuk menghapus semua formula, simpan .xlsx, lalu unggah ulang.'
  }
  if (msg.includes('makro') || msg.includes('vba')) {
    return 'Langkah berikutnya: simpan file menggunakan Save As dengan tipe Excel Workbook (.xlsx), lalu unggah ulang.'
  }
  if (msg.includes('header')) {
    return 'Langkah berikutnya: unduh template .xlsx, pastikan nama kolom di baris 1 sama persis mulai sel A1, lalu unggah ulang.'
  }
  if (msg.includes('kosong (0 byte)')) {
    return 'Langkah berikutnya: buka atau buat ulang file .xlsx yang berisi data, simpan, lalu pilih kembali.'
  }
  if (msg.includes('batas') || msg.includes('25 mib')) {
    return 'Langkah berikutnya: kurangi jumlah baris atau bagi data ke beberapa file .xlsx yang lebih kecil.'
  }
  if (
    msg.includes('format file') ||
    msg.includes('ekstensi .xlsx') ||
    msg.includes('bukan .xls') ||
    msg.includes('pilih file workbook')
  ) {
    return 'Langkah berikutnya: simpan ulang atau ekspor data sebagai file Excel berformat .xlsx, lalu pilih file tersebut.'
  }
  return 'Langkah berikutnya: buka file di Excel dan simpan ulang sebagai .xlsx standar tanpa proteksi, atau gunakan template .xlsx lalu unggah kembali.'
})

const FIELD_LABELS: Record<string, string> = {
  name: 'Nama Anak',
  parent_name: 'Nama Orang Tua',
  nik: 'NIK',
  gender: 'Jenis Kelamin',
  date_of_birth: 'Tanggal Lahir',
  address: 'Alamat',
  rt: 'RT',
  rw: 'RW',
  'rt/rw': 'RT / RW',
  header: 'Header (Baris 1)',
  workbook: 'Isi Workbook',
  akte: 'Akta Kelahiran',
  kia: 'KIA',
  ktp: 'KTP',
  id: 'ID',
  'username/email': 'Username / Email',
  password: 'Password',
  role: 'Peran',
}

function fieldLabel(field: string): string {
  return FIELD_LABELS[field] ?? field
}

function fieldHint(field: string, message: string): string {
  const lower = message.toLowerCase()
  switch (field) {
    case 'name':
      return 'Perbaikan: isi nama lengkap anak (tidak boleh kosong, maksimal 100 karakter).'
    case 'parent_name':
      return 'Perbaikan: isi nama orang tua atau wali (tidak boleh kosong, maksimal 100 karakter).'
    case 'nik':
      if (lower.includes('duplikat') || lower.includes('sudah terdaftar')) {
        return ''
      }
      if (lower.includes('numerik')) {
        return 'Perhatian: ubah format sel NIK menjadi Teks (Text) di Excel jika terdapat angka 0 di awal agar tidak terpotong.'
      }
      if (lower.includes('kosong')) {
        return 'Info: sel NIK kosong otomatis diisi "-" dan tetap dapat diimpor.'
      }
      return 'Perbaikan: isi NIK sebagai teks/angka valid maksimal 50 karakter, atau kosongkan sel jika belum memiliki NIK.'
    case 'gender':
      return 'Perbaikan: isi kolom Jenis Kelamin dengan huruf L (Laki-laki) atau P (Perempuan).'
    case 'date_of_birth':
      if (lower.includes('melewati hari ini')) {
        return 'Perbaikan: pastikan tanggal lahir tidak berada di masa depan.'
      }
      return 'Perbaikan: gunakan format tanggal YYYY-MM-DD (misal 2021-08-17) atau format tanggal Excel yang valid.'
    case 'rt':
      return 'Perbaikan: isi RT dengan bilangan bulat positif (misal 1, 2, 3) atau kosongkan.'
    case 'rw':
      if (lower.includes('cakupan')) {
        return 'Perbaikan: sesuaikan nilai RW dengan wilayah RW akun Anda, atau kosongkan agar otomatis mengikuti RW Anda.'
      }
      return 'Perbaikan: isi kolom RW dengan angka 1 sampai 12.'
    case 'rt/rw':
      return 'Perbaikan: pastikan kolom RT dan RW hanya berisi bilangan bulat tanpa huruf atau simbol.'
    case 'workbook':
      return 'Perbaikan: tambahkan minimal satu baris data anak mulai dari baris ke-2 pada sheet pertama.'
    case 'header':
      return 'Info: kolom tambahan di luar template tidak diproses.'
    default:
      return ''
  }
}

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
  if (pending.value) return
  clear()
  if (!file.value) {
    error.value = 'Pilih file workbook .xlsx terlebih dahulu sebelum memeriksa.'
    return
  }
  if (!file.value.name.toLowerCase().endsWith('.xlsx')) {
    error.value =
      'Format file tidak didukung. Pilih file Excel berformat .xlsx (bukan .xls, .csv, atau file lain), lalu klik Periksa workbook.'
    return
  }
  if (file.value.size === 0) {
    error.value =
      'File workbook kosong (0 byte). Pastikan file .xlsx berisi data lalu pilih ulang.'
    return
  }
  if (file.value.size > 25 * 1024 * 1024) {
    error.value =
      'Ukuran file melebihi batas 25 MiB. Kurangi jumlah baris atau pisahkan workbook menjadi beberapa file .xlsx.'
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
  <div class="stack wb-flow">
    <p v-if="kind === 'import' && !preview" class="wb-hint muted">
      Unggah file <strong>.xlsx</strong> tanpa formula atau makro (maksimal 25 MiB) sesuai urutan kolom template.
      <a href="/api/v1/excel/children/template" download>Unduh template .xlsx</a>
    </p>
    <form class="stack" @submit.prevent="inspect">
      <label>
        Workbook Excel
        <input
          ref="input"
          type="file"
          accept=".xlsx"
          :disabled="Boolean(pending)"
          :aria-invalid="Boolean(error)"
          :aria-describedby="error ? 'wb-upload-error' : undefined"
          required
          @change="select"
        />
      </label>
      <button :disabled="Boolean(pending) || !file">Periksa workbook</button>
    </form>
    <LoadingStatus
      v-if="pending"
      :label="
        pending === 'preview' ? 'Memeriksa workbook' : 'Menerapkan perubahan'
      "
      :inline="true"
    />
    <div v-if="error" id="wb-upload-error" class="error wb-alert" role="alert">
      <p>{{ error }}</p>
      <p v-if="errorNextStep" class="wb-next-step">{{ errorNextStep }}</p>
    </div>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <div v-if="preview" class="stack wb-preview">
      <div class="wb-summary">
        <p class="wb-summary-counts">
          {{ preview.row_count }} catatan valid ·
          {{ preview.error_count }} kesalahan ·
          {{ preview.warning_count }} peringatan
        </p>
        <p v-if="expiresLabel" class="wb-meta muted">
          Pratinjau berlaku hingga {{ expiresLabel }} WIB.
        </p>
      </div>
      <p v-if="preview.current_count !== null">
        Data saat ini ({{ preview.current_count }} catatan) akan diganti.
      </p>

      <div v-if="isEmptyWorkbook" class="wb-guidance wb-guidance-error" role="status">
        <p class="wb-guidance-title">Workbook belum berisi data anak</p>
        <p>
          File hanya berisi baris header atau semua baris data kosong. Isi minimal satu baris data anak mulai dari baris ke-2 (Nama Orang Tua, Nama Anak, NIK, Jenis Kelamin L/P, Tanggal Lahir YYYY-MM-DD, Alamat, RT, RW), simpan sebagai .xlsx, lalu pilih ulang file dan klik <strong>Periksa workbook</strong>.
        </p>
        <p>
          <a href="/api/v1/excel/children/template" download>Unduh template .xlsx</a>
        </p>
      </div>
      <div
        v-else-if="!preview.can_commit"
        class="wb-guidance wb-guidance-error"
        role="status"
      >
        <p class="wb-guidance-title">Impor ditahan — perbaiki kesalahan terlebih dahulu</p>
        <p>
          Perbaiki baris dan kolom yang ditandai pada file .xlsx Anda sesuai petunjuk di bawah, simpan perubahan, lalu pilih ulang file dan klik <strong>Periksa workbook</strong>.
        </p>
      </div>

      <section
        v-if="preview.errors.length"
        class="wb-issue-group"
        aria-label="Daftar kesalahan workbook"
      >
        <h3 class="wb-issue-heading">
          Kesalahan yang harus diperbaiki ({{ preview.error_count }})
        </h3>
        <p
          v-if="preview.error_count > preview.errors.length"
          class="wb-meta muted"
        >
          Menampilkan {{ preview.errors.length }} dari {{ preview.error_count }} kesalahan pertama.
        </p>
        <ul class="issues wb-issue-list">
          <li
            v-for="(issue, index) in preview.errors"
            :key="'err-' + index"
            class="wb-issue-item wb-issue-error"
          >
            <div class="wb-issue-top">
              <span class="wb-badge wb-badge-error">Kesalahan</span>
              <span class="wb-issue-loc">
                Baris {{ issue.row }} · Kolom {{ fieldLabel(issue.field) }}
              </span>
            </div>
            <p class="wb-issue-msg">{{ issue.message }}</p>
            <p v-if="fieldHint(issue.field, issue.message)" class="wb-issue-fix muted">
              {{ fieldHint(issue.field, issue.message) }}
            </p>
          </li>
        </ul>
      </section>

      <section
        v-if="preview.warnings.length"
        class="wb-issue-group"
        aria-label="Daftar peringatan workbook"
      >
        <h3 class="wb-issue-heading">
          Peringatan ({{ preview.warning_count }})
        </h3>
        <p
          v-if="preview.warning_count > preview.warnings.length"
          class="wb-meta muted"
        >
          Menampilkan {{ preview.warnings.length }} dari {{ preview.warning_count }} peringatan pertama.
        </p>
        <ul class="issues wb-issue-list">
          <li
            v-for="(issue, index) in preview.warnings"
            :key="'warn-' + index"
            class="wb-issue-item wb-issue-warn"
          >
            <div class="wb-issue-top">
              <span class="wb-badge wb-badge-warn">Peringatan</span>
              <span class="wb-issue-loc">
                Baris {{ issue.row }} · Kolom {{ fieldLabel(issue.field) }}
              </span>
            </div>
            <p class="wb-issue-msg">{{ issue.message }}</p>
            <p v-if="fieldHint(issue.field, issue.message)" class="wb-issue-fix muted">
              {{ fieldHint(issue.field, issue.message) }}
            </p>
          </li>
        </ul>
      </section>

      <form v-if="preview.can_commit" class="stack" @submit.prevent="commit">
        <div
          v-if="preview.requires_duplicate_acknowledgement"
          class="wb-guidance wb-guidance-warn"
        >
          <p class="wb-guidance-title">Tindakan untuk NIK duplikat</p>
          <ul class="wb-options">
            <li>
              <strong>Jika tidak disengaja:</strong> perbaiki NIK pada baris terkait di file .xlsx, simpan, lalu unggah dan periksa ulang workbook.
            </li>
            <li>
              <strong>Jika memang disengaja:</strong> tinjau daftar peringatan di atas, lalu centang kotak persetujuan di bawah untuk tetap menambahkan data.
            </li>
          </ul>
          <label class="checkbox">
            <input v-model="acknowledgement" type="checkbox" required />
            Saya setuju menambahkan baris dengan NIK duplikat.
          </label>
        </div>
        <template v-if="kind !== 'import'">
          <label>
            Konfirmasi dengan mengetik {{ expected }}
            <input v-model="confirmation" required />
          </label>
          <label>
            Password saat ini
            <input
              v-model="password"
              type="password"
              autocomplete="current-password"
              required
            />
          </label>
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
