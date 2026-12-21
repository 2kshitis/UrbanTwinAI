import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// One settings file for the whole project: city details, module switches, default look.
// URBANTWIN_CONFIG may be absolute or relative to the project root, as for the backend.
const projectRoot = fileURLToPath(new URL('..', import.meta.url))
const configPath = resolve(projectRoot, process.env.URBANTWIN_CONFIG ?? 'config/urbantwin.json')
const urbantwinConfig = JSON.parse(readFileSync(configPath, 'utf8'))

// Restart the dev server when the settings file changes.
function watchUrbantwinConfig(): Plugin {
  return {
    name: 'urbantwin-config-watch',
    configureServer(server) {
      server.watcher.add(configPath)
      server.watcher.on('change', file => { if (file === configPath) server.restart() })
    }
  }
}

export default defineConfig({
  plugins: [react(), watchUrbantwinConfig()],
  define: {
    __URBANTWIN_CONFIG__: JSON.stringify(urbantwinConfig)
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': {
        // Point at another backend, e.g. one running a different city config.
        target: process.env.URBANTWIN_API ?? 'http://127.0.0.1:8000',
        changeOrigin: true
      }
    }
  }
})
