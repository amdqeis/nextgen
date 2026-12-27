import { defineConfig, loadEnv, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'

function googleSiteVerification(token: string): Plugin {
  return {
    name: 'google-site-verification',
    transformIndexHtml() {
      if (!token) return []
      return [
        {
          tag: 'meta',
          attrs: {
            name: 'google-site-verification',
            content: token,
          },
          injectTo: 'head',
        },
      ]
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const verification = (env.VITE_GOOGLE_SITE_VERIFICATION || '').trim()

  return {
    plugins: [vue(), googleSiteVerification(verification)],
    server: {
      proxy: {
        '/api/v1': process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:8080',
      },
    },
  }
})
