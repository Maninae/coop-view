import { defineConfig } from 'vite'

// Port 5191 is canonical for coop-view (5190 belongs to birds-fly-view).
// base './' keeps asset URLs relative so the build works under the
// GitHub Pages subpath (maninae.github.io/coop-view/).
export default defineConfig({
  base: './',
  server: { port: 5191, strictPort: true },
})
