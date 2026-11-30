import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { must } from '../shared/must'
import { router } from './router'
import './styles.css'

const client = new QueryClient({ defaultOptions: { queries: { retry: 1 } } })

createRoot(must(document.getElementById('root'), 'index.html に #root がある')).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
)
