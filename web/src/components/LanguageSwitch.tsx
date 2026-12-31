import { useEffect, useRef } from 'react'
import { cn } from '../lib/cn'
import { getLang, languages, setLang, t } from '../lib/i18n'

// The switch draws the whole app anew: the focus returns to it.
let switched = false

/** EN, RU or UA; a tap changes the language at once. */
export function LanguageSwitch() {
  const chosen = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (switched) chosen.current?.focus()
    switched = false
  }, [])
  const lang = getLang()
  return (
    <div role="group" aria-label={t('Language')} className="grid grid-cols-3 gap-1 rounded-full bg-onyx p-1.5">
      {languages.map((l) => (
        <button
          key={l.id}
          ref={l.id === lang ? chosen : undefined}
          type="button"
          lang={l.id}
          aria-label={l.name}
          aria-pressed={l.id === lang}
          onClick={() => {
            switched = l.id !== lang
            setLang(l.id)
          }}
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
