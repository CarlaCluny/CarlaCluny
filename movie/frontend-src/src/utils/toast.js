import { reactive } from 'vue'

export const toasts = reactive([])
let seed = 0

export function toast(message, type = 'info', duration = 2400) {
  if (!message) return
  const id = ++seed
  toasts.push({ id, message: String(message), type })
  setTimeout(() => {
    const i = toasts.findIndex((t) => t.id === id)
    if (i > -1) toasts.splice(i, 1)
  }, duration)
}

toast.info = (m) => toast(m, 'info')
toast.success = (m) => toast(m, 'success')
toast.error = (m) => toast(m, 'error')
toast.warn = (m) => toast(m, 'warn')
