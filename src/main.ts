/** Bootstrap only: load the private site data, hand off to the App. */
import { App } from './app/app'
import { loadGroundTexture, loadSiteConfig } from './site/loader'

async function boot(): Promise<void> {
  const [site, groundTexture] = await Promise.all([loadSiteConfig(), loadGroundTexture()])
  const app = new App(site, groundTexture)
  app.start()
  document.getElementById('loading')?.remove()
}

boot().catch((bootError) => {
  const loading = document.getElementById('loading')
  if (loading) loading.textContent = `failed to load: ${bootError}`
  throw bootError
})
