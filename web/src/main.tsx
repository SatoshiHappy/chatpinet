import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { must } from '../shared/must'
import { FrozenNotice } from './components/views/FrozenNotice'
import { takeOpenFlag } from './lib/views'
import { router } from './router'
// ヘッダーの「ChatPinet」の字(Poppins の斜めの太字だけ。外のオリジンから読まない = public/_headers の CSP)
import '@fontsource/poppins/latin-800-italic.css'
import './styles.css'

const client = new QueryClient({ defaultOptions: { queries: { retry: 1 } } })
// 前に開いたビューで固まったか(表 VF)。描く前 = 枠がフラグを付け直す前に 1 回だけ読む
const frozen = takeOpenFlag(localStorage)

createRoot(must(document.getElementById('root'), 'index.html に #root がある')).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
      <FrozenNotice flag={frozen} />
    </QueryClientProvider>
  </StrictMode>,
)
