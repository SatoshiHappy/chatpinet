import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { must } from '../shared/must'
import { router } from './router'
// ヘッダーの「ChatPinet」の字(Poppins の斜めの太字だけ。外のオリジンから読まない = public/_headers の CSP)
import '@fontsource/poppins/latin-800-italic.css'
import './styles.css'

// 画面の字(M PLUS Rounded 1c。fonts.ts)は最初の描画を待たせないよう、後から別の CSS として読む(届くまでは端末の字で描く)
void import('./fonts')

const client = new QueryClient({ defaultOptions: { queries: { retry: 1 } } })

createRoot(must(document.getElementById('root'), 'index.html に #root がある')).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
)
