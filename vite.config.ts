import { defineConfig, loadEnv, type PreviewServer, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import ranking from './api/ranking'
import relay from './api/relay'

function online(server: ViteDevServer | PreviewServer) {
  const env = loadEnv(server.config.mode, server.config.root, 'KV_REST_API_')
  for (const key of ['KV_REST_API_URL', 'KV_REST_API_TOKEN']) {
    if (env[key]) process.env[key] ??= env[key]
  }
  server.middlewares.use('/api/ranking', ranking)
  server.httpServer?.on('upgrade', (request, socket, head) => {
    if (request.url === '/api/relay') relay.emit('upgrade', request, socket, head)
  })
}

export default defineConfig({
  plugins: [react(), { name: 'online-coop', configureServer: online, configurePreviewServer: online }],
})
