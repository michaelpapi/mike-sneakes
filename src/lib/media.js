// Image paths shared by the Astro pages and the browser script.
/** Product image: "p69" → /products/p69.webp, "poster:dior" → /posters/dior.webp */
export function productImage(p, small = false) {
  const sm = small ? '-sm' : '';
  return p.image.startsWith('poster:') ? `/posters/${p.image.slice(7)}${sm}.webp` : `/products/${p.image}${sm}.webp`;
}
export const posterImage = (model, small = false) => `/posters/${model}${small ? '-sm' : ''}.webp`;
export const modelFile = (model) => `/models/${model}.glb`;
/** Two-digit index, 1 → "01". */
export const pad2 = (n) => String(n).padStart(2, '0');
/** Poster still of a 3D piece in one of its colourways. */
export const piecePoster = (piece, variant = piece.variants[0], small = false) =>
  posterImage(variant.name ? `${piece.model}-${variant.name}` : piece.model, small);
