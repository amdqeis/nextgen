<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { motion } from 'motion-v'
import { ArrowLeft } from 'lucide-vue-next'
import {
  ApiError,
  ageInYears,
  api,
  auth,
  errorText,
  jakartaToday,
  type Child,
  type ChildInput,
  write,
} from './api'
import LoadingStatus from './LoadingStatus.vue'

const router = useRouter()
const route = useRoute()
const id = computed(() => (route.params.id ? Number(route.params.id) : null))
const editing = computed(() => route.path.endsWith('/edit'))
const viewing = computed(() => id.value !== null && !editing.value)
const form = reactive<ChildInput>({
  name: '',
  nik: '',
  parent_name: '',
  gender: 'L',
  date_of_birth: '',
  address: null,
  rt: null,
  rw: auth.actor?.rw_scope ?? null,
  akte: 'NO',
  kia: 'NO',
  ktp: 'NO',
})
const version = ref<number>()
const referenceDate = jakartaToday()
const error = ref('')
const pending = ref(false)
const loading = ref(false)
const conflict = ref(false)
const errorBox = ref<HTMLElement>()
const deleteDialog = ref<HTMLDialogElement>()
const fields = ref<Record<string, string[]>>({})
const documentLabels = {
  akte: 'Akta kelahiran',
  kia: 'KIA',
  ktp: 'KTP',
} as const
async function load() {
  if (!id.value) return
  loading.value = true
  error.value = ''
  try {
    const { data } = await api<{ data: Child }>('/children/' + id.value)
    const {
      id: _id,
      version: current,
      created_at: _created,
      updated_at: _updated,
      ...values
    } = data
    Object.assign(form, values)
    version.value = current
    conflict.value = false
  } catch (reason) {
    error.value = errorText(reason)
  } finally {
    loading.value = false
  }
}
onMounted(() => void load())
async function save() {
  if (pending.value) return
  pending.value = true
  error.value = ''
  fields.value = {}
  conflict.value = false
  const payload = { ...form, rt: form.rt || null }
  try {
    const { data } = await api<{ data: Child }>(
      id.value ? '/children/' + id.value : '/children',
      id.value
        ? write('PATCH', { ...payload, version: version.value })
        : write('POST', payload),
    )
    await router.replace('/data-anak/' + data.id)
  } catch (reason) {
    error.value = errorText(reason)
    if (reason instanceof ApiError) {
      fields.value = reason.fields
      conflict.value = reason.status === 409
    }
    await nextTick()
    errorBox.value?.focus()
  } finally {
    pending.value = false
  }
}
async function remove() {
  if (pending.value) return
  pending.value = true
  error.value = ''
  try {
    await api(
      '/children/' + id.value,
      write('DELETE', { version: version.value }),
    )
    deleteDialog.value?.close()
    await router.replace('/data-anak')
  } catch (reason) {
    error.value = errorText(reason)
    deleteDialog.value?.close()
  } finally {
    pending.value = false
  }
}
</script>
<template>
  <section>
    <RouterLink class="back-link" to="/data-anak"
      ><ArrowLeft :size="17" /> Data anak</RouterLink
    >
    <header class="page-heading">
      <div>
        <h1>
          {{
            viewing
              ? form.name || 'Detail anak'
              : editing
                ? 'Edit data anak'
                : 'Tambah anak'
          }}
        </h1>
        <p v-if="viewing && version">Catatan pendataan RW {{ form.rw }}</p>
      </div>
      <RouterLink
        v-if="viewing && version"
        class="button primary"
        :to="'/data-anak/' + id + '/edit'"
        >Edit data</RouterLink
      >
    </header>
    <LoadingStatus v-if="loading" label="Memuat catatan anak" />
    <p v-if="error" ref="errorBox" class="error" role="alert" tabindex="-1">
      {{ error }}
      <button
        v-if="conflict || (id && !version)"
        type="button"
        class="quiet"
        @click="load"
      >
        Muat data terbaru
      </button>
    </p>
    <template v-if="!loading && viewing && version">
      <dl class="panel details">
        <div>
          <dt>Nama orang tua</dt>
          <dd>{{ form.parent_name }}</dd>
        </div>
        <div>
          <dt>NIK</dt>
          <dd>{{ form.nik }}</dd>
        </div>
        <div>
          <dt>Jenis kelamin</dt>
          <dd>{{ form.gender === 'L' ? 'Laki-laki' : 'Perempuan' }}</dd>
        </div>
        <div>
          <dt>Tanggal lahir</dt>
          <dd>{{ form.date_of_birth }}</dd>
        </div>
        <div>
          <dt>Usia per {{ referenceDate }}</dt>
          <dd>{{ ageInYears(form.date_of_birth, referenceDate) }} tahun</dd>
        </div>
        <div>
          <dt>Alamat</dt>
          <dd>{{ form.address || '—' }}</dd>
        </div>
        <div>
          <dt>RT / RW</dt>
          <dd>{{ form.rt ?? '—' }} / {{ form.rw }}</dd>
        </div>
        <div v-for="(label, key) in documentLabels" :key="key">
          <dt>{{ label }}</dt>
          <dd>{{ form[key] === 'YES' ? 'Ya' : 'Tidak' }}</dd>
        </div>
      </dl>
      <button class="danger" @click="deleteDialog?.showModal()">
        Hapus data
      </button>
      <dialog
        ref="deleteDialog"
        aria-labelledby="delete-child-title"
        @cancel="pending && $event.preventDefault()"
      >
        <motion.div :initial="{ opacity: 0.7 }" :animate="{ opacity: 1 }">
          <h2 id="delete-child-title">Hapus data anak?</h2>
          <p>Catatan {{ form.name }} akan dihapus.</p>
          <div class="actions">
            <button
              autofocus
              :disabled="pending"
              @click="deleteDialog?.close()"
            >
              Batal</button
            ><button class="danger" :disabled="pending" @click="remove">
              {{ pending ? 'Menghapus…' : 'Hapus catatan' }}
            </button>
          </div>
        </motion.div>
      </dialog>
    </template>
    <form
      v-if="!loading && !viewing && (!id || version)"
      class="panel form-grid"
      @submit.prevent="save"
    >
      <label
        >Nama anak<input
          v-model="form.name"
          required
          maxlength="100"
          :aria-invalid="Boolean(fields.name)"
        /><small v-if="fields.name">{{ fields.name.join(' ') }}</small></label
      >
      <label
        >Nama orang tua<input
          v-model="form.parent_name"
          required
          maxlength="100"
          :aria-invalid="Boolean(fields.parent_name)"
        /><small v-if="fields.parent_name">{{
          fields.parent_name.join(' ')
        }}</small></label
      >
      <label
        >NIK<input
          v-model="form.nik"
          required
          maxlength="50"
          :aria-invalid="Boolean(fields.nik)"
        /><small v-if="fields.nik">{{ fields.nik.join(' ') }}</small></label
      >
      <label
        >Jenis kelamin<select v-model="form.gender">
          <option value="L">Laki-laki</option>
          <option value="P">Perempuan</option>
        </select></label
      >
      <label
        >Tanggal lahir<input
          v-model="form.date_of_birth"
          type="date"
          required
          :aria-invalid="Boolean(fields.date_of_birth)"
        /><small v-if="fields.date_of_birth">{{
          fields.date_of_birth.join(' ')
        }}</small></label
      >
      <label>Alamat<input v-model="form.address" /></label>
      <label
        >RT<input v-model.number="form.rt" type="number" min="1" step="1"
      /></label>
      <label
        >RW<select
          v-model="form.rw"
          required
          :disabled="Boolean(auth.actor?.rw_scope)"
        >
          <option :value="null">Pilih RW</option>
          <option v-for="district in 12" :key="district" :value="district">
            RW {{ district }}
          </option>
        </select></label
      >
      <label v-for="(label, key) in documentLabels" :key="key"
        >{{ label
        }}<select v-model="form[key]">
          <option value="NO">Tidak</option>
          <option value="YES">Ya</option>
        </select></label
      >
      <div class="actions full">
        <RouterLink class="button" :to="id ? '/data-anak/' + id : '/data-anak'"
          >Batal</RouterLink
        ><button class="primary" :disabled="pending">
          {{ pending ? 'Menyimpan…' : 'Simpan data' }}
        </button>
        <LoadingStatus
          v-if="pending"
          label="Menyimpan perubahan"
          :inline="true"
        />
      </div>
    </form>
  </section>
</template>
