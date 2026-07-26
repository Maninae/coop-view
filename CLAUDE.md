# coop-view

A live 3D rendering of the family backyard: satellite imagery draped on the
ground, stylized low-poly houses/fences/trees on top, a red A-frame chicken
coop, and two procedural hens wandering the lawn. The sky tracks the real
clock via suncalc: actual sun and moon positions, golden hour, stars at night,
windows that glow after dusk.

**Privacy model.** This renders a family home. The repo is public, so no
committed file may contain the address, coordinates, OSM way id, or plaintext
imagery. All location data lives in gitignored `assets-private/`; the public
demo ships only AES-GCM blobs in `public/assets-encrypted/` (see
`tools/encrypt-assets.mjs`), unlocked in-browser by a passphrase that is never
stored in the repo (local copy: `assets-private/passphrase.txt`).

## Commands

```bash
npm run dev        # vite dev server; ALWAYS port 5191 (5190 = birds-fly-view)
npm run build      # tsc + vite build → dist/ (rarely needed; local app)
npx tsc --noEmit   # typecheck (strict)
```

Regenerating the private site data (only needed if the yard layout changes):

```bash
python3 tools/stitch_ground.py       # satellite ground texture from Esri tiles
python3 tools/build_site_config.py   # OSM footprints + traced features → site-config.json
```

Debug URL params: `?time=21:30` (freeze sky at a time; `[` / `]` shift ±30min,
`0` returns to live), `?cam=x,y,z&look=x,y,z` (camera framing, used by
screenshot tooling).

## Architecture

```
src/
  main.ts          bootstrap only: load private data, construct App
  config.ts        cross-cutting constants (palette, camera, chicken params)  [LOCKED]
  types.ts         THE CONTRACTS: all cross-module interfaces               [LOCKED]
  app/             App coordinator: renderer, camera, frame loop, HUD. State lives HERE.
  site/            runtime loaders for gitignored assets-private/ data
  sky/             suncalc-driven sun/moon/stars/dome/lighting + time scrub
  world/           ground plane, house extrusions + gable roof, fences, trees, coop
  chickens/        procedural hen meshes + wander/peck/scratch state machine
tools/             Python data prep (writes into assets-private/, never src/)
assets-private/    GITIGNORED: satellite texture, site-config.json (coords, footprints)
```

Rules that keep this navigable:

- **Contracts are law.** `types.ts` / `config.ts` change only via the coordinator.
- **Dependencies flow one way:** `main → app → (sky | world | chickens | site) → types/config`.
  Sibling modules never import each other.
- **Scene frame:** +X east, +Y up, +Z south, meters, origin at ground center.
  SkyState azimuth: 0 = north, π/2 = east. All site geometry arrives in this
  frame from `site-config.json`; no lat/lon math exists in src/.
- **Hot paths allocate nothing.** Every `update()` runs at 60fps.
- **No monoliths:** split files before ~300 lines. No em-dashes in any file.

## Verification

Screenshot loop (Playwright, python): load `http://localhost:5191/` with
`?time=` and `?cam=` params, capture, and READ the image. Verify day, night
(stars + window glow), and hen motion (two captures ≥5s apart must differ).
