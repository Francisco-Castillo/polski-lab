// Diferencia palabra por palabra entre dos textos (sin dependencias). Solo calcula; no toca el DOM.
// Devuelve una lista de tramos { type: 'same' | 'del' | 'add', text } que, leídos sin los 'add', reconstruyen
// el original y, sin los 'del', el texto corregido.

const tokenize = (s) => String(s ?? '').match(/\s+|[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) ?? [];

export function diffText(before, after) {
  const a = tokenize(before);
  const b = tokenize(after);
  // Subsecuencia común más larga; los textos del diario son cortos, así que la tabla completa es suficiente.
  const lcs = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const out = [];
  const push = (type, text) => {
    const last = out[out.length - 1];
    if (last && last.type === type) last.text += text; else out.push({ type, text });
  };
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { push('same', a[i]); i++; j++; }
    else if (lcs[i + 1][j] >= lcs[i][j + 1]) push('del', a[i++]);
    else push('add', b[j++]);
  }
  while (i < a.length) push('del', a[i++]);
  while (j < b.length) push('add', b[j++]);
  return out;
}
