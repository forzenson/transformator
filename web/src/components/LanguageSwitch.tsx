import { cn } from '../lib/cn'
import { languages, setLang, t, useLang } from '../lib/i18n'

/** EN, RU or UA; a tap changes the language at once. The screen that shows it calls useLang(). */
export function LanguageSwitch() {
  const lang = useLang()
  return (
    <div role="group" aria-label={t('Language')} className="grid grid-cols-3 gap-1 rounded-full bg-onyx p-1.5">
      {languages.map((l) => (
        <button
          key={l.id}
          type="button"
          lang={l.id}
          aria-label={l.name}
          aria-pressed={l.id === lang}
          onClick={() => setLang(l.id)}
          className={cn(
            'min-h-11 rounded-full px-4 text-body font-bold transition',
            l.id === lang ? 'bg-lime text-onyx' : 'text-white',
          )}
        >
          {l.short}
        </button>
      ))}
    </div>
  )
}
