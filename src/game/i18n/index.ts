import { en } from './en.ts'
import { ptBR } from './pt-BR.ts'
import { esMX } from './es-MX.ts'

export const languages = ['en', 'pt-BR', 'es-MX'] as const
export type Language = (typeof languages)[number]
export const languageNames = { en: 'English', 'pt-BR': 'Português (Brasil)', 'es-MX': 'Español (México)' }
export const messages = { en, 'pt-BR': ptBR, 'es-MX': esMX }
