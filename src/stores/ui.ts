import { create } from 'zustand';
import { uid } from '@/lib/utils';

export type ToastTone = 'success' | 'error' | 'info';

export interface Toast {
  id: string;
  tone: ToastTone;
  message: string;
}

interface UiState {
  toasts: Toast[];
  sidebarOpen: boolean;
  toast: (message: string, tone?: ToastTone) => void;
  dismiss: (id: string) => void;
  setSidebar: (open: boolean) => void;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

export const useUi = create<UiState>((set, get) => ({
  toasts: [],
  sidebarOpen: false,
  toast: (message, tone = 'success') => {
    const id = uid('toast');
    set((s) => ({ toasts: [...s.toasts, { id, tone, message }] }));
    const timer = setTimeout(() => get().dismiss(id), 3600);
    timers.set(id, timer);
  },
  dismiss: (id) => {
    const timer = timers.get(id);
    if (timer) clearTimeout(timer);
    timers.delete(id);
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },
  setSidebar: (open) => set({ sidebarOpen: open })
}));
