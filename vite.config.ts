import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import relay from './api/relay'

function online(server: ViteDevServer | PreviewServer) {
  server.httpServer?.on('upgrade', (request, socket, head) => {
    if (request.url === '/api/relay') relay.emit('upgrade', request, socket, head)
  })
}

export default defineConfig({
  plugins: [react(), { name: 'online-coop', configureServer: online, configurePreviewServer: online }],
})
