import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

type Locale = 'zh' | 'en'
const Language = createContext<{ locale: Locale; toggle: () => void } | null>(null)

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>(() => localStorage.getItem('wanwu.locale') === 'en' ? 'en' : 'zh')
  useEffect(() => {
    document.documentElement.lang = locale
    localStorage.setItem('wanwu.locale', locale)
  }, [locale])
  return <Language.Provider value={{ locale, toggle: () => setLocale(locale === 'zh' ? 'en' : 'zh') }}>
    {children}
  </Language.Provider>
}

export function useLanguage() {
  const { locale, toggle } = useContext(Language)!
  return { locale, toggle, t: (zh: string, en: string) => locale === 'zh' ? zh : en }
}

export function LanguageSwitch() {
  const { toggle, t } = useLanguage()
  return <button type="button" className="language-switch" onClick={toggle}>{t('English', '中文')}</button>
}
