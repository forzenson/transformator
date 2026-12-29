import { createBrowserRouter } from 'react-router'
import { routes } from './routes'

// A swipe back that the browser has animated itself is not animated again
// (index.css). Before the router, which hears of it next.
window.addEventListener('popstate', (e) => {
  const root = document.documentElement
  root.classList.toggle('swiped', (e as { hasUAVisualTransition?: boolean }).hasUAVisualTransition === true)
  setTimeout(() => root.classList.remove('swiped'), 500)
})

export const router = createBrowserRouter(routes)
