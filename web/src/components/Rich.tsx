/** A text whose **words in stars** are bold, so a sentence stays one text to translate. */
export function Rich({ text }: { text: string }) {
  return <>{text.split('**').map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part))}</>
}
