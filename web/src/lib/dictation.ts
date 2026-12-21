import { useEffect, useRef, useState } from 'react'

// The part of the Web Speech API we use; browsers name it SpeechRecognition
// or webkitSpeechRecognition (Safari), and some have neither.
type Recognition = {
  lang: string
  interimResults: boolean
  continuous: boolean
  start(): void
  stop(): void
  abort(): void
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
}
type RecognitionCtor = new () => Recognition

function recognitionCtor(): RecognitionCtor | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

/**
 * Dictation into a text field: start(base) listens and calls onText with
 * base plus what was heard so far; the text is never sent by itself.
 */
export function useDictation(onText: (text: string) => void) {
  const ctor = recognitionCtor()
  const [listening, setListening] = useState(false)
  const [error, setError] = useState('')
  const rec = useRef<Recognition | null>(null)
  const latest = useRef(onText)
  useEffect(() => {
    latest.current = onText
  })
  // Ends listening and drops whatever is still being recognised, so text
  // that was already sent does not come back.
  // Also clears an old error. Some browsers send no end event after abort.
  function abort() {
    setError('')
    const r = rec.current
    if (!r) return
    r.onresult = null
    r.onend = null
    rec.current = null
    setListening(false)
    r.abort()
  }
  useEffect(() => () => abort(), [])

  function start(base: string) {
    if (!ctor || rec.current) return
    const r = new ctor()
    r.lang = navigator.language || 'en-US'
    r.interimResults = true
    // One phrase per tap: continuous recognition repeats text on some phones.
    r.continuous = false
    const prefix = base.trim() ? base.trimEnd() + ' ' : ''
    r.onresult = (e) => {
      let heard = ''
      for (let i = 0; i < e.results.length; i++) heard += e.results[i]![0]!.transcript
      latest.current(prefix + heard.trimStart())
    }
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setError('Microphone access is blocked.')
      else if (e.error === 'audio-capture') setError('No microphone found.')
      else if (e.error === 'network') setError('Dictation needs an internet connection.')
      else if (e.error !== 'no-speech' && e.error !== 'aborted') setError('Could not hear you. Try again.')
    }
    r.onend = () => {
      rec.current = null
      setListening(false)
    }
    setError('')
    rec.current = r
    setListening(true)
    try {
      r.start()
    } catch {
      rec.current = null
      setListening(false)
      setError('Could not start the microphone.')
    }
  }

  return { supported: !!ctor, listening, error, start, stop: () => rec.current?.stop(), abort }
}
