import { create } from 'zustand'

const THEME_KEY = 'reina_theme'

function getInitialTheme() {
  const stored = localStorage.getItem(THEME_KEY)
  if (stored === 'light' || stored === 'sepia') return stored

  if (window.matchMedia?.('(prefers-color-scheme: light)').matches) return 'light'

  return 'dark'
}

export const useThemeStore = create((set) => ({
  theme: getInitialTheme(),

  setTheme: (theme) => {
    localStorage.setItem(THEME_KEY, theme)
    set({ theme })
  },

  cycleTheme: () => {
    set((state) => {
      const next = state.theme === 'dark' ? 'light' : state.theme === 'light' ? 'sepia' : 'dark'
      localStorage.setItem(THEME_KEY, next)
      return { theme: next }
    })
  }
}))
