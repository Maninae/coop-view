import { defineConfig } from 'vite'

// Port 5191 is canonical for coop-view (5190 belongs to birds-fly-view).
export default defineConfig({
  server: { port: 5191, strictPort: true },
})
