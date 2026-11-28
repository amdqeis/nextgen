import type { RouteMeta } from 'vue-router'
import type { Actor } from './api'

export function signedInHome(actor: Actor) {
  if (actor.must_change_password) return '/change-password'
  return actor.role === 'USER' ? '/account' : '/dashboard'
}

export function canAccessRoute(actor: Actor, meta: RouteMeta) {
  if (meta.records && actor.role === 'USER') return false
  return !Array.isArray(meta.roles) || meta.roles.includes(actor.role)
}
