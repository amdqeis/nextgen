<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  reactive,
  ref,
  watch,
} from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { ArrowLeft, X } from 'lucide-vue-next'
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
import {
  type ChildPanelMode,
  createEmptyChildForm,
  serializeChildForm,
} from './child-editor'
import './child-editor.css'
import LoadingStatus from './LoadingStatus.vue'

const props = withDefaults(
  defineProps<{
    embedded?: boolean
    mode?: ChildPanelMode
    childId?: number | null
    defaultRw?: number | null
  }>(),
  {
    embedded: false,
    mode: undefined,
    childId: undefined,
  },
)

const emit = defineEmits<{
  cancel: []
  edit: [id: number]
  saved: [child: Child, mode: 'add' | 'edit']
  deleted: [id: number]
  'dirty-change': [dirty: boolean]
}>()

const router = useRouter()
const route = useRoute()

const effectiveId = computed<number | null>(() => {
  if (props.embedded) {
    return props.mode === 'add' ? null : (props.childId ?? null)
  }
  return route.params.id ? Number(route.params.id) : null
})

const effectiveMode = computed<ChildPanelMode>(() => {
  if (props.embedded) return props.mode ?? 'detail'
  if (effectiveId.value === null) return 'add'
  return route.path.endsWith('/edit') ? 'edit' : 'detail'
})

const editing = computed(() => effectiveMode.value === 'edit')
const viewing = computed(() => effectiveMode.value === 'detail')
const adding = computed(() => effectiveMode.value === 'add')

const form = reactive<ChildInput>(
  createEmptyChildForm(auth.actor?.rw_scope ?? props.defaultRw ?? null),
)
const savedSnapshot = ref(serializeChildForm(form))
const version = ref<number>()
const referenceDate = jakartaToday()
const error = ref('')
const pending = ref(false)
const loading = ref(false)
const conflict = ref(false)
const shaking = ref(false)
const errorBox = ref<HTMLElement>()
const panelHeading = ref<HTMLElement>()
const deleteDialog = ref<HTMLDialogElement>()
const discardDialog = ref<HTMLDialogElement>()
const fields = ref<Record<string, string[]>>({})
const formId = 'child-editor-form'

let loadController: AbortController | undefined
let loadSequence = 0
let shakeTimer: ReturnType<typeof setTimeout> | undefined
let discardResolver: ((discard: boolean) => void) | undefined

const documentLabels = {
  akte: 'Akta kelahiran',
  kia: 'KIA',
  ktp: 'KTP',
} as const

const isDirty = computed(
  () =>
    !viewing.value &&
    !loading.value &&
    serializeChildForm(form) !== savedSnapshot.value,
)

watch(isDirty, (dirty) => {
  emit('dirty-change', dirty)
})

function handleBeforeUnload(event: BeforeUnloadEvent) {
  if (!isDirty.value && !pending.value) return
  event.preventDefault()
  event.returnValue = ''
}

onMounted(() => {
  window.addEventListener('beforeunload', handleBeforeUnload)
})

onUnmounted(() => {
  loadController?.abort()
  if (shakeTimer) clearTimeout(shakeTimer)
  window.removeEventListener('beforeunload', handleBeforeUnload)
  if (discardResolver) {
    discardResolver(false)
    discardResolver = undefined
  }
})

function triggerShake() {
  shaking.value = false
  if (shakeTimer) clearTimeout(shakeTimer)
  void nextTick(() => {
    shaking.value = true
    shakeTimer = setTimeout(() => {
      shaking.value = false
    }, 360)
  })
}

function resetToAdd() {
  loadController?.abort()
  loadSequence += 1
  loading.value = false
  error.value = ''
  fields.value = {}
  conflict.value = false
  version.value = undefined
  Object.assign(form, createEmptyChildForm(auth.actor?.rw_scope ?? props.defaultRw ?? null))
  savedSnapshot.value = serializeChildForm(form)
}

async function load() {
  const id = effectiveId.value
  if (!id || adding.value) {
    resetToAdd()
    return
  }

  loadController?.abort()
  const controller = new AbortController()
  loadController = controller
  const seq = ++loadSequence

  loading.value = true
  error.value = ''
  fields.value = {}
  conflict.value = false
  version.value = undefined

  try {
    const { data } = await api<{ data: Child }>('/children/' + id, {
      signal: controller.signal,
    })
    if (controller.signal.aborted || seq !== loadSequence) return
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
    savedSnapshot.value = serializeChildForm(form)
  } catch (reason) {
    if (controller.signal.aborted || seq !== loadSequence) return
    error.value = errorText(reason)
  } finally {
    if (!controller.signal.aborted && seq === loadSequence) {
      loading.value = false
    }
  }
}

watch(
  [effectiveMode, effectiveId],
  () => {
    void load()
  },
  { immediate: true },
)

async function save() {
  if (pending.value) return
  pending.value = true
  error.value = ''
  fields.value = {}
  conflict.value = false
  const payload = { ...form, rt: form.rt || null }
  const id = effectiveId.value
  const wasAdd = adding.value
  try {
    const { data } = await api<{ data: Child }>(
      id ? '/children/' + id : '/children',
      id
        ? write('PATCH', { ...payload, version: version.value })
        : write('POST', payload),
    )
    const {
      id: _id,
      version: current,
      created_at: _created,
      updated_at: _updated,
      ...values
    } = data
    Object.assign(form, values)
    version.value = current
    savedSnapshot.value = serializeChildForm(form)
    if (props.embedded) {
      emit('saved', data, wasAdd ? 'add' : 'edit')
    } else {
      await router.replace('/data-anak/' + data.id)
    }
  } catch (reason) {
    error.value = errorText(reason)
    if (reason instanceof ApiError) {
      fields.value = reason.fields
      conflict.value = reason.status === 409
      if (Object.keys(reason.fields).length > 0) {
        triggerShake()
      }
    }
    await nextTick()
    errorBox.value?.focus()
  } finally {
    pending.value = false
  }
}

async function remove() {
  const id = effectiveId.value
  if (pending.value || !id) return
  pending.value = true
  error.value = ''
  try {
    await api('/children/' + id, write('DELETE', { version: version.value }))
    deleteDialog.value?.close()
    savedSnapshot.value = serializeChildForm(form)
    if (props.embedded) {
      emit('deleted', id)
    } else {
      await router.replace('/data-anak')
    }
  } catch (reason) {
    error.value = errorText(reason)
    deleteDialog.value?.close()
    await nextTick()
    errorBox.value?.focus()
  } finally {
    pending.value = false
  }
}

function confirmDiscard(): Promise<boolean> {
  if (!isDirty.value) return Promise.resolve(true)
  if (discardResolver) return Promise.resolve(false)
  return new Promise<boolean>((resolve) => {
    discardResolver = resolve
    discardDialog.value?.showModal()
  })
}

function resolveDiscard(discard: boolean) {
  discardDialog.value?.close()
  const resolve = discardResolver
  discardResolver = undefined
  resolve?.(discard)
}

function focusPanel() {
  void nextTick(() => {
    panelHeading.value?.focus()
  })
}

if (!props.embedded) {
  onBeforeRouteLeave(async () => {
    return await confirmDiscard()
  })
}

defineExpose({
  isDirty,
  isPending: pending,
  confirmDiscard,
  focusPanel,
})

const headingText = computed(() =>
  viewing.value
    ? form.name || 'Detail anak'
    : editing.value
      ? 'Edit data anak'
      : 'Tambah anak',
)

const canShowForm = computed(
  () => !loading.value && !viewing.value && (!effectiveId.value || version.value),
)
</script>

<template>
  <component :is="embedded ? 'div' : 'section'" :class="embedded ? 'child-panel-shell' : undefined">
    <template v-if="!embedded">
      <RouterLink class="back-link" to="/data-anak"
        ><ArrowLeft :size="17" /> Data anak</RouterLink
      >
      <header class="page-heading">
        <div>
          <h1 ref="panelHeading" tabindex="-1">{{ headingText }}</h1>
          <p v-if="viewing && version">Catatan pendataan RW {{ form.rw }}</p>
        </div>
        <RouterLink
          v-if="viewing && version"
          class="button primary"
          :to="'/data-anak/' + effectiveId + '/edit'"
          >Edit data</RouterLink
        >
      </header>
    </template>

    <header v-else class="child-panel-header">
      <div class="child-panel-header-text">
        <h2 ref="panelHeading" tabindex="-1">{{ headingText }}</h2>
        <p v-if="viewing && version" class="child-panel-subtitle">
          Catatan pendataan RW {{ form.rw }}
        </p>
        <p v-else-if="adding" class="child-panel-subtitle">
          Isi data anak baru pada daftar pendataan.
        </p>
        <p v-else-if="editing && version" class="child-panel-subtitle">
          Perbarui catatan tanpa meninggalkan daftar.
        </p>
      </div>
      <div class="child-panel-header-actions">
        <button
          type="button"
          class="icon-button"
          aria-label="Tutup panel"
          :disabled="pending"
          @click="emit('cancel')"
        >
          <X :size="18" aria-hidden="true" />
        </button>
      </div>
    </header>

    <div :class="embedded ? 'child-panel-body' : undefined">
      <LoadingStatus v-if="loading" label="Memuat catatan anak" />
      <p v-if="error" ref="errorBox" class="error" role="alert" tabindex="-1">
        {{ error }}
        <button
          v-if="conflict || (effectiveId && !version)"
          type="button"
          class="quiet"
          @click="load"
        >
          Muat data terbaru
        </button>
      </p>

      <template v-if="!loading && viewing && version">
        <dl :class="embedded ? 'child-editor-details' : 'panel details'">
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
        <div :class="embedded ? 'child-editor-danger-zone' : 'actions'">
          <button
            type="button"
            class="danger"
            :disabled="pending"
            @click="deleteDialog?.showModal()"
          >
            Hapus data
          </button>
          <button
            v-if="embedded && effectiveId"
            type="button"
            class="primary"
            :disabled="pending"
            @click="emit('edit', effectiveId)"
          >
            Edit data
          </button>
        </div>
      </template>

      <form
        v-if="canShowForm"
        :id="embedded ? formId : undefined"
        :class="[
          embedded ? 'child-editor-form' : 'panel form-grid',
          { 'child-field-shake': shaking },
        ]"
        @submit.prevent="save"
      >
        <label class="full"
          >Nama anak<input
            v-model="form.name"
            required
            maxlength="100"
            :disabled="pending"
            :aria-invalid="Boolean(fields.name)"
            :aria-describedby="fields.name ? 'err-name' : undefined"
          /><small v-if="fields.name" id="err-name" class="child-field-error">{{
            fields.name.join(' ')
          }}</small></label
        >
        <label class="full"
          >Nama orang tua<input
            v-model="form.parent_name"
            required
            maxlength="100"
            :disabled="pending"
            :aria-invalid="Boolean(fields.parent_name)"
            :aria-describedby="fields.parent_name ? 'err-parent' : undefined"
          /><small
            v-if="fields.parent_name"
            id="err-parent"
            class="child-field-error"
            >{{ fields.parent_name.join(' ') }}</small
          ></label
        >
        <label class="full"
          >NIK<input
            v-model="form.nik"
            required
            maxlength="50"
            :disabled="pending"
            :aria-invalid="Boolean(fields.nik)"
            :aria-describedby="fields.nik ? 'err-nik' : undefined"
          /><small v-if="fields.nik" id="err-nik" class="child-field-error">{{
            fields.nik.join(' ')
          }}</small></label
        >
        <label
          >Jenis kelamin<select
            v-model="form.gender"
            :disabled="pending"
            :aria-invalid="Boolean(fields.gender)"
            :aria-describedby="fields.gender ? 'err-gender' : undefined"
          >
            <option value="L">Laki-laki</option>
            <option value="P">Perempuan</option>
          </select><small
            v-if="fields.gender"
            id="err-gender"
            class="child-field-error"
            >{{ fields.gender.join(' ') }}</small
          ></label
        >
        <label
          >Tanggal lahir<input
            v-model="form.date_of_birth"
            type="date"
            required
            :disabled="pending"
            :aria-invalid="Boolean(fields.date_of_birth)"
            :aria-describedby="fields.date_of_birth ? 'err-dob' : undefined"
          /><small
            v-if="fields.date_of_birth"
            id="err-dob"
            class="child-field-error"
            >{{ fields.date_of_birth.join(' ') }}</small
          ></label
        >
        <label class="full"
          >Alamat<input
            v-model="form.address"
            :disabled="pending"
            :aria-invalid="Boolean(fields.address)"
            :aria-describedby="fields.address ? 'err-address' : undefined"
          /><small
            v-if="fields.address"
            id="err-address"
            class="child-field-error"
            >{{ fields.address.join(' ') }}</small
          ></label
        >
        <label
          >RT<input
            v-model.number="form.rt"
            type="number"
            min="1"
            step="1"
            :disabled="pending"
            :aria-invalid="Boolean(fields.rt)"
            :aria-describedby="fields.rt ? 'err-rt' : undefined"
          /><small v-if="fields.rt" id="err-rt" class="child-field-error">{{
            fields.rt.join(' ')
          }}</small></label
        >
        <label
          >RW<select
            v-model="form.rw"
            aria-label="RW"
            required
            :disabled="pending || Boolean(auth.actor?.rw_scope)"
            :aria-invalid="Boolean(fields.rw)"
            :aria-describedby="fields.rw ? 'err-rw' : undefined"
          >
            <option :value="null">Pilih RW</option>
            <option v-for="district in 12" :key="district" :value="district">
              RW {{ district }}
            </option>
          </select><small v-if="fields.rw" id="err-rw" class="child-field-error">{{
            fields.rw.join(' ')
          }}</small></label
        >
        <div :class="embedded ? 'child-editor-docs' : 'full child-editor-docs'">
          <label v-for="(label, key) in documentLabels" :key="key"
            >{{ label
            }}<select
              v-model="form[key]"
              :disabled="pending"
              :aria-invalid="Boolean(fields[key])"
            >
              <option value="NO">Tidak</option>
              <option value="YES">Ya</option>
            </select><small v-if="fields[key]" class="child-field-error">{{
              fields[key].join(' ')
            }}</small></label
          >
        </div>
        <div v-if="!embedded" class="actions full">
          <RouterLink
            class="button"
            :to="effectiveId ? '/data-anak/' + effectiveId : '/data-anak'"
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
    </div>

    <footer v-if="embedded && canShowForm" class="child-panel-footer">
      <LoadingStatus
        v-if="pending"
        label="Menyimpan perubahan"
        :inline="true"
      />
      <div class="child-panel-footer-actions">
        <button type="button" :disabled="pending" @click="emit('cancel')">
          Batal
        </button>
        <button
          type="submit"
          :form="formId"
          class="primary"
          :disabled="pending"
        >
          {{ pending ? 'Menyimpan…' : 'Simpan data' }}
        </button>
      </div>
    </footer>

    <dialog
      ref="deleteDialog"
      aria-labelledby="delete-child-title"
      @cancel="pending && $event.preventDefault()"
    >
      <div class="child-dialog-panel">
        <h2 id="delete-child-title">Hapus data anak?</h2>
        <p>Catatan {{ form.name }} akan dihapus.</p>
        <div class="actions">
          <button
            type="button"
            autofocus
            :disabled="pending"
            @click="deleteDialog?.close()"
          >
            Batal</button
          ><button
            type="button"
            class="danger"
            :disabled="pending"
            @click="remove"
          >
            {{ pending ? 'Menghapus…' : 'Hapus catatan' }}
          </button>
        </div>
      </div>
    </dialog>

    <dialog
      ref="discardDialog"
      aria-labelledby="discard-child-title"
      @cancel.prevent="resolveDiscard(false)"
    >
      <div class="child-dialog-panel">
        <h2 id="discard-child-title">Buang perubahan yang belum disimpan?</h2>
        <p>Perubahan pada formulir anak belum disimpan dan akan hilang.</p>
        <div class="actions">
          <button
            type="button"
            autofocus
            @click="resolveDiscard(false)"
          >
            Lanjut edit</button
          ><button
            type="button"
            class="danger"
            @click="resolveDiscard(true)"
          >
            Buang perubahan
          </button>
        </div>
      </div>
    </dialog>
  </component>
</template>
