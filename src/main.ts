/** Bootstrap only: load the site data (plain or password-gated), hand off to the App. */
import { App } from './app/app'
import { loadSiteData } from './site/loader'

async function boot(): Promise<void> {
  const { site, groundTexture } = await loadSiteData()
  const app = new App(site, groundTexture)
  app.start()
  document.getElementById('loading')?.remove()
}

boot().catch((bootError) => {
  const loading = document.getElementById('loading')
  if (loading) loading.textContent = `failed to load: ${bootError}`
  throw bootError
})
