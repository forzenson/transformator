import { useEffect, useRef, useState } from 'react'
import { getLang, t, useLang } from '../lib/i18n'

type GoogleId = {
  initialize: (o: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: 'popup' }) => void
  renderButton: (el: HTMLElement, o: Record<string, string | number>) => void
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } }
  }
}

const SCRIPT = 'https://accounts.google.com/gsi/client?hl='
let loading: Promise<void> | null = null

function loadScript() {
  if (window.google?.accounts.id) return Promise.resolve()
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script')
    s.src = SCRIPT + getLang()
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => {
      loading = null
      reject(new Error('Google sign-in did not load'))
    }
    document.head.appendChild(s)
  })
  return loading
}

/** Google's own "Sign in with Google" button; hands back the ID token. */
export function GoogleButton({ clientId, onCredential }: { clientId: string; onCredential: (c: string) => void }) {
  const lang = useLang()
  const el = useRef<HTMLDivElement>(null)
  const callback = useRef(onCredential)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    callback.current = onCredential
  })

  useEffect(() => {
    let live = true
    loadScript().then(
      () => {
        const id = window.google?.accounts.id
        if (!live || !id || !el.current) return
        el.current.replaceChildren()
        id.initialize({ client_id: clientId, callback: (r) => callback.current(r.credential), ux_mode: 'popup' })
        id.renderButton(el.current, {
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text: 'continue_with',
          width: 300,
          locale: lang,
        })
      },
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [clientId, lang])

  if (failed)
    return (
      <p className="text-center text-body font-semibold text-crimson">
        {t('Google sign-in did not load. Check your connection.')}
      </p>
    )
  return <div ref={el} className="flex min-h-11 justify-center" data-testid="google-button" />
}
