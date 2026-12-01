import { $, byId, DATA, addToBag, pickedSize, share } from './core.js';

const p = byId.get(DATA.open);
const sizes = $('[data-pp-sizes]');
const err = $('[data-pp-err]');
$('[data-pp-add]').addEventListener('click', () => {
  const size = pickedSize(sizes, err);
  if (size) addToBag(p.id, size);
});
sizes.addEventListener('change', () => { err.textContent = ''; });
$('[data-pp-share]').addEventListener('click', () => share(p));
