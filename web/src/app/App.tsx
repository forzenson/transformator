import { useState } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router/dom'
import { AuthProvider } from '../auth/AuthContext'
import { useLang } from '../lib/i18n'
import { createQueryClient } from './queryClient'
import { router } from './router'

export function App() {
  const [queryClient] = useState(createQueryClient)
  const lang = useLang()
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider key={lang} router={router} />
      </AuthProvider>
    </QueryClientProvider>
  )
}
