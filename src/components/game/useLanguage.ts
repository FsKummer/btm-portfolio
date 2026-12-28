import { createContext, useContext } from 'react'
import { messages } from '../../game/i18n'
import type { Language } from '../../game/i18n'

export const LanguageContext = createContext<Language>('en')
export function useLanguage() {
  const language = useContext(LanguageContext)
  return { language, t: messages[language] }
}
