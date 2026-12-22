import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { cn } from '../lib/cn'

const control =
  'min-h-[50px] w-full border-[1.5px] border-onyx bg-white px-5 py-3 text-base font-medium text-onyx placeholder:text-onyx/60'

/** A label above any control; passes the generated id to it. */
function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-body font-semibold text-onyx">
        {label}
      </label>
      {children(id)}
    </div>
  )
}

export function Input({ label, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <Field label={label}>{(id) => <input id={id} className={cn(control, 'rounded-full')} {...rest} />}</Field>
}

export function TextArea({ label, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  return (
    <Field label={label}>
      {(id) => <textarea id={id} rows={3} className={cn(control, 'rounded-field')} {...rest} />}
    </Field>
  )
}

export function Select({ label, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  return (
    <Field label={label}>
      {(id) => (
        <select id={id} className={cn(control, 'rounded-full')} {...rest}>
          {children}
        </select>
      )}
    </Field>
  )
}
