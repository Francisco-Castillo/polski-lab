// Utilidades de texto polaco. Funciones puras.

/** Quita diacríticos polacos (ą ć ę ł ń ó ś ź ż) y cualquier otro acento. */
export function stripDiacritics(s) {
  return String(s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .normalize('NFC');
}

/** Minúsculas, sin puntuación de borde, espacios colapsados. Conserva diacríticos. */
export function normalizeStrict(s) {
  return String(s)
    .normalize('NFC')
    .toLowerCase()
    .replace(/[.,;:!?¿¡"„”«»()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Como normalizeStrict pero sin diacríticos. Sirve de clave de búsqueda y duplicados. */
export function normalizeLoose(s) {
  return stripDiacritics(normalizeStrict(s));
}

/** Identificador legible a partir de texto: "Jak się masz?" → "jak-sie-masz". */
export function slugify(s, max = 60) {
  return normalizeLoose(s)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/, '');
}

/** Distancia de Levenshtein (para detectar erratas de ortografía). */
export function editDistance(a, b) {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/** Quita acentos del español pero conserva la ñ (cambia el significado: año ≠ ano). */
export function stripAccentsKeepEnye(s) {
  return String(s)
    .replace(/ñ/g, '\u0001')
    .replace(/Ñ/g, '\u0002')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\u0001/g, 'ñ')
    .replace(/\u0002/g, 'Ñ')
    .normalize('NFC');
}
