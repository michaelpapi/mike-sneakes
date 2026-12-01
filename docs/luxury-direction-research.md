# Mike's Sneaks: luxury 3D direction (research, 28 Nov 2026)

Michael's brief: drop the basketball and manga theme. Build a modern luxury sneaker shop that's 3D and interactive, with things that move and transition, background changes and more. The manga issue was "nice, but boring", and it reads as 2017.

## Why the manga version felt dated

- **Neo-brutalism from around 2017–2020.** Chunky 3px borders, hard offset shadows, halftone dots, comic SFX. Every element shouts, so nothing feels expensive.
- **No hero object.** The shoe was one panel among many, and luxury needs a single star.
- **Motion was decoration.** A one-off cover intro and card hovers. Motion never carried the browsing.
- **Dirty 3D.** The scanned models look used, and a luxury shop can't show a dirty shoe.

## What the strong references do

| Reference | What it does | What to take |
|---|---|---|
| **Rollie** (Awwwards SOTD, Shopify) | Light, colourful shoes shown through animation, type and layout, with some 3D | E-commerce can be award-level without a heavy WebGL world |
| **Lemkus** (SOTD, South African sneaker retailer) | Its strongest jury scores were for animation and transitions. Accessibility and performance scored lowest | Proof an African sneaker retailer can lead on motion. Don't repeat its weak performance |
| **SOLK** (SOTD 2025, prelaunch sneaker) | Infinite scroll, sound, storytelling, 3D | Drop-style storytelling for a single release |
| **Shoe Surgeon "Finely Crafted"** (SOTD) | An immersive 3D tour of a custom-shoe studio | A custom-lab story told in 3D space |
| **Nike "Infinite Space"** (Air Max Dn8) | WebAR portal into an endless WebGL world | One colour per release; the shoe owns the world |
| **Axel Arigato** | The stores are built to feel like "walking into a gallery"; the site is clean (Next.js, Helvetica Now) | Gallery restraint: white space, one object, small type |
| **SSENSE** | Uppercase grotesque UI chrome; one editorial serif moment per page | The luxury retail grammar: quiet UI, loud product |
| **Kith** | Cinematic visuals, careful product presentation, scores top marks on product-page reviews | Every pair gets a campaign-like moment |
| **Codrops 3D sneaker grid** (Feb 2026, R3F) | The catalogue as a curved 3D space; transitions can be interrupted mid-flight | "Environment is part of the sell" |
| **Colour-switch product sliders** (Awwwards elements) | Switching colourway or product changes the background world | The background change Michael asked for |

## Does 3D earn its weight?

- **Conversion:** Shopify case studies report big gains from 3D on product pages.
  - Rebecca Minkoff: 44% more add-to-cart after 3D interaction, 27% more orders.
  - Gunner Kennels: 40% more orders, 5% fewer returns.
- **Nigerian data cost:** about ₦431–800 per GB in 2026 (NCC / TechCabal figures).
  - A 1.5MB 3D shoe costs the visitor roughly ₦1. Data cost is not the real constraint any more.
- **The real risk is speed and weak GPUs, not price.**
  - 4G is now about 54% of Nigerian mobile connections, and 3G is down to about 5% (May 2026).
  - Rule: 3D on capable devices, an instant image fallback, nothing blocks first paint.

## The asset problem: decide this first

A luxury 3D site lives or dies on clean models. Mike's current 3D models are scans of shoes he may not stock. Options:

1. **Photograph Mike's real pairs from 4 angles, then run image-to-3D on them.**
   - Tools: Hunyuan3D V3, Tripo (multi-view), Trellis 2.
   - Gives a GLB of the shoe he actually sells.
   - Quality is good, not perfect. Each model needs a clean-up pass, and a 3D artist can polish the hero pairs.
2. **Use clean CC-BY models for the hero and showroom only.**
   - Example: Shopify's *Materials Variants Shoe* (Khronos sample, CC BY 4.0). It has 3 built-in colourways (Beach, Midnight, Street) that model-viewer and three.js can switch between. Ideal for the colourway-to-background demo, but it's a generic shoe.
3. **2.5D for the catalogue, real 3D for the hero only.**
   - The product PNG cut-outs are given depth: tilt, parallax, shadow and a colour world per pair.
   - Cheap, fast, and works on every phone. This is the realistic baseline for a catalogue of dozens of pairs.

Recommended: 3 + 2 now, then 1 as Mike photographs his stock.

## Platform features available now (no heavy library)

- **View Transitions:** same-document support in Chrome 111+, Firefox 144+ and Safari 18+. Good for a pair growing from the grid into its product page.
- **CSS scroll-driven animations:** Chrome 115+ and Firefox 123+, with an IntersectionObserver fallback. Scroll-triggered animations arrive in Chrome 145.

## Motion rules (from the pasted design-engineering skills)

- Animate `transform` and `opacity` only. Change the background "world" by cross-fading pre-coloured layers, not by animating colour on the whole page.
- Use custom curves:
  - `--ease-out: cubic-bezier(.23,1,.32,1)`
  - `--ease-in-out: cubic-bezier(.77,0,.175,1)`
- Keep timing tight: UI under 300ms; drawers and the bag up to 500ms.
  - The colour-world change is "marketing motion", so it can run about 700–900ms.
- Buttons press to `scale(.97)`. Nothing animates in from `scale(0)`.
- Hover effects only behind `(hover: hover) and (pointer: fine)`.
- Use interruptible transitions, not keyframes, for anything a user can trigger quickly.
- Stagger 30–80ms. Reduced motion keeps fades and drops movement.
- Test on a mid-range Android, not a laptop.
