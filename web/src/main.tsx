import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { must } from '../shared/must'
import { router } from './router'
// ヘッダーの「ChatPinet」の字(Poppins の斜めの太字だけ。外のオリジンから読まない = public/_headers の CSP)
import '@fontsource/poppins/latin-800-italic.css'
// 画面の字(M PLUS Rounded 1c。本文の 500 と太字の 800 だけ。字の範囲ごとに分かれ、使う字の分だけを読む)
import '@fontsource/m-plus-rounded-1c/500.css'
import '@fontsource/m-plus-rounded-1c/800.css'
import './styles.css'

const client = new QueryClient({ defaultOptions: { queries: { retry: 1 } } })

createRoot(must(document.getElementById('root'), 'index.html に #root がある')).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
)
