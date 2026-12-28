import './LanguageMenu.css'
import { languages, languageNames } from '../../game/i18n'
import { cabinet } from '../../game/store/cabinet'
import { useLanguage } from './useLanguage'

export function LanguageButton() {
  const { language, t } = useLanguage()
  return (
    <button
      type="button"
      id="language-button"
      className="utility language-button"
      aria-haspopup="dialog"
      aria-label={t.language + ' · ' + languageNames[language]}
      onClick={() => cabinet.dialog('language')}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        aria-hidden="true"
      >
        <circle cx="8" cy="8" r="6.8" />
        <ellipse cx="8" cy="8" rx="3.1" ry="6.8" />
        <path d="M1.5 6h13m-13 4h13" />
      </svg>
      <span>{languageNames[language]}</span>
      <b>{language.split('-')[0]}</b>
      <i aria-hidden="true" />
    </button>
  )
}

export function LanguageOptions({ compact = false }: { compact?: boolean }) {
  const { language, t } = useLanguage()
  return (
    <div className={'language-options' + (compact ? ' inline' : '')} role="group" aria-label={t.language}>
      {languages.map((code) => (
        <button
          key={code}
          data-nav
          data-default={!compact && language === code ? '' : undefined}
          aria-label={languageNames[code]}
          lang={code}
          aria-pressed={language === code}
          onClick={() => {
            cabinet.setLanguage(code)
            if (!compact) cabinet.dialog(null)
          }}
        >
          <b aria-hidden="true">{code}</b>
          <span>{languageNames[code]}</span>
          {!compact && language === code && <i aria-hidden="true">✓</i>}
        </button>
      ))}
    </div>
  )
}
