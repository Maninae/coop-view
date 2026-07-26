# coop view 🐔

A live 3D rendering of a family backyard and its two resident chickens, Pidgey and HeiHei. Real satellite imagery draped on the ground, stylized low-poly houses and fences on top, and a sky that tracks the actual clock: golden hour when it is golden hour there, stars and glowing windows after dusk, the moon in its real phase.

The demo is password-gated for the family's privacy. Everything that could identify the location (satellite imagery, building geometry) ships only as AES-256-GCM ciphertext in `public/assets-encrypted/`, decrypted in the browser with a passphrase (PBKDF2-SHA256, 600k rounds, WebCrypto). No address, coordinates, or plaintext imagery exists anywhere in this repository.

## The residents

- **Pidgey**, a rusty brown hen who mostly pecks.
- **HeiHei**, a black hen named after the world's least competent rooster.

Both are procedural low-poly meshes with a wander / peck / scratch state machine, walk cycles synced to ground speed, and a healthy respect for the coop's personal space.

## Stack

three.js + TypeScript + vite. Sun and moon positions from [suncalc](https://github.com/mourner/suncalc). Ground imagery © Esri, Maxar, Earthstar Geographics; building footprints © OpenStreetMap contributors.

## Controls

Drag to orbit, scroll to zoom. `?time=21:30` freezes the sky at any time of day; `[` and `]` nudge it by 30 minutes, `0` returns to now.

## Development

```bash
npm install
npm run dev    # port 5191
```

Without the private data directory (not in this repo) the app runs in encrypted-demo mode and shows the password gate. The `tools/` scripts regenerate the private site data from public map sources for whoever holds the seed file.
