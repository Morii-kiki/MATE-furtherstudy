import { create } from 'zustand'

export interface ToastMessage {
  id: number
  icon: string
  title: string
  desc?: string
}

interface ToastState {
  toasts: ToastMessage[]
  push: (toast: Omit<ToastMessage, 'id'>) => void
  remove: (id: number) => void
}

let nextId = 1

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],
  push: (toast) => {
    const id = nextId++
    set((state) => ({ toasts: [...state.toasts, { ...toast, id }] }))
    setTimeout(() => get().remove(id), 4200)
  },
  remove: (id) => set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
}))

export const pushToast = (toast: Omit<ToastMessage, 'id'>) => useToastStore.getState().push(toast)
