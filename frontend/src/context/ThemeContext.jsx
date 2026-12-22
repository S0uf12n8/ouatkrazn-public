import { createContext, useContext, useState } from 'react'

const ThemeContext = createContext(null)

export function ThemeProvider({ children }) {
  const [dark, setDark] = useState(false)
  const [lang, setLang] = useState('fr') // 'fr' | 'ar'

  function toggleDark() { setDark(d => !d) }
  function toggleLang() { setLang(l => l === 'fr' ? 'ar' : 'fr') }

  return (
    <ThemeContext.Provider value={{ dark, lang, toggleDark, toggleLang }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() { return useContext(ThemeContext) }
