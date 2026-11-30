import type { LocationQuery, LocationQueryRaw } from 'vue-router'
import type { ChildInput } from './api'

export type ChildPanelMode = 'add' | 'edit' | 'detail'

export interface ChildPanelState {
  mode: ChildPanelMode
  id: number | null
}

function parsePositiveId(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null
}

export function parseChildPanelQuery(
  query: LocationQuery,
): ChildPanelState | null {
  const editId = parsePositiveId(query.edit)
  if (editId !== null) return { mode: 'edit', id: editId }

  const detailId = parsePositiveId(query.detail)
  if (detailId !== null) return { mode: 'detail', id: detailId }

  if (query.editor === 'add') return { mode: 'add', id: null }

  return null
}

export function buildChildPanelQuery(
  current: LocationQuery,
  next: { mode: ChildPanelMode; id?: number | null } | null,
  rw?: number | '',
): LocationQueryRaw {
  const query: LocationQueryRaw = { ...current }
  delete query.editor
  delete query.edit
  delete query.detail

  if (rw !== undefined) {
    if (rw) query.rw = String(rw)
    else delete query.rw
  }

  if (next) {
    if (next.mode === 'add') query.editor = 'add'
    else if (next.mode === 'edit' && next.id) query.edit = String(next.id)
    else if (next.mode === 'detail' && next.id) query.detail = String(next.id)
  }

  return query
}

export function createEmptyChildForm(rwScope: number | null): ChildInput {
  return {
    name: '',
    nik: '',
    parent_name: '',
    gender: 'L',
    date_of_birth: '',
    address: null,
    rt: null,
    rw: rwScope,
    akte: 'NO',
    kia: 'NO',
    ktp: 'NO',
  }
}

export function serializeChildForm(form: ChildInput): string {
  return JSON.stringify({
    name: form.name,
    nik: form.nik,
    parent_name: form.parent_name,
    gender: form.gender,
    date_of_birth: form.date_of_birth,
    address: form.address || null,
    rt: form.rt || null,
    rw: form.rw ?? null,
    akte: form.akte,
    kia: form.kia,
    ktp: form.ktp,
  })
}
