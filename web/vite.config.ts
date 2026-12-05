import { cloudflare } from '@cloudflare/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { DEV_AUD, DEV_PORT, DEV_TEAM_DOMAIN, devAccess } from './dev/access-plugin.ts'

export default defineConfig(({ command }) => ({
  // shadcn/ui の置き場の @/(components.json の aliases)は tsconfig の paths から読む
  resolve: { tsconfigPaths: true },
  // 開発サーバーは開発用のログインの公開鍵の置き場と同じ所で待つ(dev/access-plugin.ts)
  server: { host: '127.0.0.1', port: DEV_PORT, strictPort: true },
  // 字のファイルは CSS に埋めない(端末は woff2 しか読まないので、埋めると使わない woff の分まで CSS が重くなる)
  build: { assetsInlineLimit: (file: string) => (/\.woff2?$/.test(file) ? false : undefined) },
  plugins: [
    devAccess(),
    react(),
    tailwindcss(),
    cloudflare(
      command === 'serve'
        ? // 開発だけ: チームのドメインを開発サーバーに向ける(ビルドでは wrangler.jsonc のまま)
          { config: (c) => ({ vars: { ...c.vars, ACCESS_TEAM_DOMAIN: DEV_TEAM_DOMAIN, ACCESS_AUD: DEV_AUD } }) }
        : {},
    ),
  ],
}))
