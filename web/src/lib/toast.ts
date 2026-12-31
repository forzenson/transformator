import { useSyncExternalStore } from 'react'
import type { Key } from './i18n'

/** A short note at the bottom of the screen, with at most one action; translated when shown. */
export type Toast = { id: number; text: Key; action?: { label: Key; run: () => void } }

let current: Toast | null = null
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

/** Shows a toast for `ms` (6 s by default), replacing any other. */
export function showToast(t: Omit<Toast, 'id'>, ms = 6000) {
  clearTimeout(timer)
  current = { ...t, id: (current?.id ?? 0) + 1 }
  emit()
  timer = setTimeout(dismissToast, ms)
}

export function dismissToast() {
  clearTimeout(timer)
  current = null
  emit()
}

export function useToast() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
  )
}
