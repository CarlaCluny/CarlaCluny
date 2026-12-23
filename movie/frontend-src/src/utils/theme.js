const KEY = 'anime-theme'

export function applyTheme(mode) {
  const theme = mode || localStorage.getItem(KEY) || 'light'
  document.documentElement.setAttribute('data-theme', theme)
  localStorage.setItem(KEY, theme)
  return theme
}

export function currentTheme() {
  return document.documentElement.getAttribute('data-theme') || 'light'
}

export function toggleTheme() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark'
  applyTheme(next)
  return next
}
