# Mike's Sneaks: build notes

A one-page sneaker shop that's one live 3D room:

- **Hero**: a shoe (the knit runner in black, set in `site.json → hero.piece`) floats in front of a giant MIKE'S SNEAKS wordmark. It leans toward the cursor, and you can drag it to spin it (it keeps spinning, then settles). Three more shoes drift behind it at different depths.
- **Piece**: as you scroll, the hero shoe flies across the page in one full turn. Then it turns over: side, sole, top, while the three promises (checked by hand, honest grades, to your door) light up one at a time.
- **Arc**: the shoe lands in an arc of seven 3D pieces. Fling it left and right (drag, trackpad or shift+wheel), or tap a shoe to bring it forward. The front shoe slowly turns. Colourway swatches re-paint the shoe and the room. It sizes itself to the window: three whole shoes on wider screens, one at a time under 700px; shoes that don't fit shrink away instead of hanging off the edge.
- **Wall**: every pair for sale hangs on a curved wall, two rows that always fit one screen. Each pair gets the same cell (picture fitted in, label underneath), and the columns divide the window exactly, so at rest you only ever see whole pairs. Move it with drag, trackpad / shift+wheel, or the arrows under it; it snaps to a column. Pairs bob, and on desktop they lift and tilt toward the cursor. Tap one: it floats forward, the others fade back, the room takes its colour and a sheet opens with sizes, Add to bag and Details. Filters re-hang the wall; a List switch shows plain cards.

Pairs go in the **bag**, and checkout opens WhatsApp with the order. Nothing is paid on the site.

Astro 7 static site on Netlify, three.js for the 3D (bundled, no CDN). One fixed canvas sits behind the page and every 3D object follows a box in the HTML, so the layout stays in CSS.

Design rules:
- Mostly black, white and cream (paper `#EEEBE4`).
- Colour comes from the room: each section, piece colourway and picked pair sets the background, as a cross-fade.
- Archivo variable (normal to wide) for type, Instrument Serif italic for accents.

## Run it

```bash
npm install
npm run dev        # local preview
npm run build      # validate data → build to dist/
npm test           # unit tests: bag, totals, refs, filters, WhatsApp messages
npm run e2e        # browser test of the whole flow (needs Chrome and a served dist/, see the top of scripts/e2e.mjs)
```

Netlify reads `netlify.toml`: build command `npm run build`, publish folder `dist`, Node 22, plus cache headers.


## What the owner edits

| File | What's in it |
|---|---|
| `src/data/site.json` | WhatsApp number, Instagram, address, hours, delivery options, preorder terms, custom price, sizes, leads sheet. `hero` sets which 3D piece is the hero shoe and which three float behind it. |
| `src/data/products.json` | Categories, every pair (price, sizes, condition, status, colour tone), and the `pieces` list of 3D shoes |
| `src/data/credits.json` | Who made each 3D model and its licence |

`npm run build` runs `scripts/validate.mjs` first. It stops the build on bad data, for example:
- an unknown category
- a missing image or `-sm` thumbnail
- a bad tone colour
- a GLB over 1.8MB
- a 3D piece without a credit, a phone `.m.glb`, a `rot` or a poster per colourway

It warns, but still builds, while the WhatsApp number is the placeholder and while any 3D model is marked `"placeholder": true`.

### Adding a pair

1. Put a transparent cut-out PNG at `intake/products/<image>.png`.
2. Run `npm run images`. That writes `public/products/<image>.webp` (max 1200px) and the 420px `-sm.webp` used on phones, on the wall and in the cards.
3. Add the pair to `products.json`:

```json
{ "id": "aj11-concord", "name": "Air Jordan 11", "nickname": "Concord", "brand": "Jordan",
  "category": "court", "condition": "new", "status": "in-stock", "price": 240000,
  "sizes": ["42", "43", "44"], "image": "p76", "since": "1995",
  "tone": { "bg": "#E6E4E0", "ink": "dark" },
  "blurb": "Patent leather and a carbon plate." }
```

   - `category`: `court`, `street` or `run` (add more under `categories`).
   - `condition`: `new`, `preloved` or `custom`. Give pre-loved pairs a `"grade": "9/10, original box"`. The Custom filter chip shows up once any pair is `custom`.
   - `status`: `in-stock` or `preorder`.
   - `tone.bg`: the room colour when the pair is picked off the wall, its card and its product page.
     - Pick a pale tint of the shoe's main colour, or a near-black for dark pairs.
     - `ink` is `dark` (black text) on pale colours and `light` (cream text) on dark ones.
4. Run `npm run og` to make its link preview, then build.


## Page map

- **Hero** (`Hero.astro`): wordmark (under the canvas), the hero shoe's box `[data-anchor="hero"]`, three floater boxes, headline and buttons.
- **Piece** (`Piece.astro`): 290svh tall with a pinned scene. Scroll drives the flight and the three turns.
- **Arc** (`Arc.astro`, `#pieces`): drag, tap, arrows, the ← → keys, colourway swatches, and "Ask about this pair" (WhatsApp, names the colourway).
- **Wall** (`Wall.astro`, `#wall`): filters, Wall/List switch, the 3D wall, name and price labels under each pair, and the pair sheet. Esc or ✕ puts the pair back.
- **Preorder & custom** (`Reserve.astro`): two cards with the terms and a request button each.
- **Footer**: order steps, contact, a large wordmark and the model credits.
- `/p/<id>/`: each pair's own page, in its tone, with sizes, Add, Ask on WhatsApp, Share, details and "More from the wall". No 3D there, so it stays light.
- `404`: "This box is empty."

### When there's no 3D

`src/scripts/home.js` decides. 3D stays off with reduced motion, Data Saver, 2G, under 2GB of memory or no WebGL2. If the hero model fails to load, the page falls back too. Then:
- posters (stills rendered from the same models) stand in for every shoe and float with CSS;
- the arc swaps posters (arrows, swipe, keys);
- the wall shows as the card list.

For testing: `?3d=0` forces the fallback, `?3d=1` forces 3D.

## The 3D pieces (placeholders)

Each piece has a desktop GLB and a lighter phone `.m.glb` (smaller textures).

| Piece | Files (desktop / phone) | Where | Status |
|---|---|---|---|
| Grey oblique low | `dior` 1.41MB / 1.18MB | arc | **Placeholder.** Dior-style. Author and licence unknown. |
| Blue skate low | `skate` 239KB / 113KB | hero floater, arc | **Placeholder.** Vans-style. Author and licence unknown. |
| Chunky two-tone | `fila` 503KB / 366KB | hero floater, arc | **Placeholder.** Fila-style. Author and licence unknown. |
| Knit runner (Night, Blush, Ocean) | `variants` 476KB / 217KB | **hero shoe**, piece, arc (first) | Khronos sample (Shopify), CC BY 4.0, fine to keep |
| Chunky monogram runner | `runner` 1.70MB / 864KB | arc | **Placeholder.** Author and licence unknown. |
| Knit trail runner | `reebok` 350KB / 195KB | arc | **Placeholder.** Reebok-style. Author and licence unknown. |
| White custom low | `white-low` 460KB / 287KB | hero floater, arc | **Placeholder.** Author and licence to confirm. |

Michael asked for branded models as stand-ins. They are **display pieces, not for sale**, and the arc says so. They still have to be replaced, or properly licensed, before launch: six of the seven have no confirmed author or licence, and several carry brand marks.

### Swapping in Mike's own pairs

1. Make a GLB of the pair, either with a phone-scan app (Polycam, Luma, KIRI) or with image-to-3D from good photos.
2. Compress a desktop and a phone version (each must stay under 1.8MB):

```bash
npx @gltf-transform/cli optimize in.glb public/models/<name>.glb   --compress meshopt --texture-compress webp --texture-size 1024
npx @gltf-transform/cli optimize in.glb public/models/<name>.m.glb --compress meshopt --texture-compress webp --texture-size 512
```

3. Add it to `products.json → pieces`:

```json
{ "id": "mike-af1", "model": "<name>", "name": "Hand-painted AF1", "rot": [0, 0, 0], "orbit": "32deg 74deg 78%",
  "variants": [{ "name": "", "label": "White", "bg": "#EFEDE8", "ink": "dark" }] }
```

   - `rot` (degrees, x/y/z) turns the model so the toe points right, the sole is down and the outer side faces you. Check it with `npm run posters -- --side <name>` → `intake/posters/side-<name>.png`.
   - `variants`: one per colourway. `name` is the GLB's material variant (empty if it has none); `bg`/`ink` set the room.
4. Add a credit to `credits.json` (for your own scans: `"author": "Mike's Sneaks", "license": "Own work"`), and remove the placeholder entry you replaced.
5. Make the posters: `npm run posters -- <name>`, then `npm run images`.
6. To make it the hero shoe or a floater, set `site.json → hero.piece` / `hero.floaters`.

## Shop flow

- **Adding**: choose a size, then Add to bag. Add without a size shows "Pick a size first".
- **Bag**:
  - A drawer, saved in `localStorage` under `msw-bench`, with +/− and remove.
  - Preorder pairs are marked, with the deposit terms.
- **Checkout**:
  - Name, Pickup or Delivery (the address field appears for delivery), and a note.
  - Opens `wa.me/<number>?text=…` with ref `MSW-ORD-yymmdd-XXXX`.
  - Name and address are remembered for next time.
- **Requests**: preorder (`MSW-PRE-…`) and custom design (`MSW-CUS-…`), both sent to WhatsApp.
- **"Did it send?"**:
  - Shown when the customer comes back from WhatsApp, for up to 12 hours.
  - "Yes" clears the bag.
  - "Send again" reopens the same message.
- **Leads** (optional): if `site.json → leads.url` is set, each order and request is POSTed as `text/plain` JSON:

```json
{ "token": "...", "type": "order|custom|preorder", "ref": "MSW-ORD-261128-K3F9",
  "data": { ... }, "page": "/", "at": "2026-11-28T12:00:00.000Z" }
```

  This is the same shape as the earlier Apps Script sites, but it has **not been tested against that Code.gs**. Check the field names before switching it on. With `leads.url` empty, the site logs to the console instead.


## Motion and performance

- **Motion rules:**
  - Only `transform` and `opacity` animate in the page. Room colours are two-layer cross-fades.
  - Every 3D object eases toward a target pose each frame, so drags, flings and scroll all feel weighted and can be interrupted.
  - Drags are horizontal only; vertical swipes still scroll the page.
  - Hover lift on the wall only happens with a real mouse.
  - Under `prefers-reduced-motion` there is no live 3D; posters stay still.
- **Phone weight** (390px, 3D on, measured): about 1.4MB compressed on first load (page, three.js, the hero shoe and the three floaters). Scrolling the whole page brings it to about 3MB, because the other arc pieces and the wall photos load only as you reach them.
- **Keeping it smooth:**
  - The canvas renders only while a 3D section is near the screen and the tab is visible.
  - Pixel ratio is capped at 1.5 on phones and 1.75 on desktop. If frames run slow, it drops further on its own.
  - Each frame reads the page boxes once, then writes.
- **Fonts:** subset and self-hosted. Archivo variable is cut to weights 300–800 and widths 100–125. The ₦ sign has its own 1.4KB file.

## Scripts

| Script | Purpose |
|---|---|
| `npm run images` (`scripts/images.py`) | Intake PNGs → product and poster WebPs, plus all `-sm` thumbnails |
| `npm run posters` (`scripts/posters.mjs`) | Renders poster stills of the 3D pieces with three.js (needs Chrome). `--side` renders orientation checks. |
| `npm run og` (`scripts/og.py`) | 1200×630 link previews: a cover, and each pair in its tone |
| `scripts/validate.mjs` | Data checks (runs on every build) |
| `npm run e2e` (`scripts/e2e.mjs`) | Browser test: 3D load, piece turns, arc + colourways, wall → sheet → bag, list view, filters, checkout message, requests, product page, no-3D fallback, reduced motion |

## Logo

Mike hasn't sent a logo yet, so the site uses a placeholder mark:
- a round wheel mark (`src/components/Logo.astro`, also the favicon);
- a wide "MIKE'S SNEAKS" wordmark in Archivo at width 125, also used giant in the hero.

If he has a real logo, replace `Logo.astro` and `public/favicon.svg`, and re-run `npm run og`.

## To confirm with Mike before launch

The full list is in `site.json → confirm`. The main items:

- the WhatsApp number (still the placeholder `2348000000000`) and Instagram handle;
- every price, size, condition and grade;
- preorder deposit, lead time and refund rule;
- custom price and turnaround;
- hours and pickup address;
- **the six placeholder 3D models**, to be replaced with his own pairs or properly licensed.

The product photos show real brands. That's fine for describing what's on sale, and the footer says the store is independent.
