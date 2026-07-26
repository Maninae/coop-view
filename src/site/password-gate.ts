/** Full-screen password gate for the public demo. Pure DOM, no framework.
 *  promptPassword() resolves with the entered passphrase; call again with an
 *  error message to re-prompt after a failed decrypt. */

let overlay: HTMLDivElement | null = null
let input: HTMLInputElement | null = null
let errorLine: HTMLDivElement | null = null

function buildGate(): void {
  overlay = document.createElement('div')
  overlay.id = 'password-gate'
  overlay.innerHTML = `
    <div class="gate-card">
      <div class="gate-emoji">🐔</div>
      <div class="gate-title">the coop is locked</div>
      <div class="gate-sub">family &amp; friends: enter the passphrase</div>
      <input type="password" autocomplete="current-password" autofocus />
      <div class="gate-error"></div>
    </div>`
  const style = document.createElement('style')
  style.textContent = `
    #password-gate { position: fixed; inset: 0; z-index: 20; display: flex;
      align-items: center; justify-content: center; background: #0b0e14; }
    .gate-card { text-align: center; color: #f4ead2;
      font: 15px ui-monospace, SFMono-Regular, Menlo, monospace; }
    .gate-emoji { font-size: 44px; margin-bottom: 10px; }
    .gate-title { font-size: 18px; margin-bottom: 4px; }
    .gate-sub { opacity: 0.7; margin-bottom: 16px; }
    .gate-card input { background: #161b26; color: #f4ead2; border: 1px solid #3a4356;
      border-radius: 6px; padding: 10px 12px; font: inherit; width: 260px;
      text-align: center; outline: none; }
    .gate-card input:focus { border-color: #7a8ab0; }
    .gate-error { color: #e08a7a; min-height: 20px; margin-top: 10px; }`
  document.head.appendChild(style)
  document.body.appendChild(overlay)
  input = overlay.querySelector('input')
  errorLine = overlay.querySelector('.gate-error')
}

export function promptPassword(errorMessage?: string): Promise<string> {
  if (!overlay) buildGate()
  document.getElementById('loading')?.remove()
  if (errorLine) errorLine.textContent = errorMessage ?? ''
  if (input) {
    input.value = ''
    input.focus()
  }
  return new Promise((resolve) => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Enter' || !input || input.value.length === 0) return
      input.removeEventListener('keydown', onKey)
      resolve(input.value)
    }
    input?.addEventListener('keydown', onKey)
  })
}

export function removeGate(): void {
  overlay?.remove()
  overlay = null
  input = null
  errorLine = null
}
