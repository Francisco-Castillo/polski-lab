// Runner mínimo de pruebas: funciona en el navegador y en Node, sin dependencias.
const registry = [];

export function test(name, fn) {
  registry.push({ name, fn });
}

/** Lanzar dentro de una prueba para marcarla como omitida (p. ej. sin IndexedDB). */
export class Skip extends Error {}

export function assert(cond, message = 'Aserción fallida') {
  if (!cond) throw new Error(message);
}

export function assertEqual(actual, expected, message = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${message} esperado ${e}, recibido ${a}`.trim());
}

export async function assertThrows(fn, contains = '') {
  try {
    await fn();
  } catch (err) {
    if (contains && !String(err.message).includes(contains)) {
      throw new Error(`Se esperaba un error con "${contains}", pero fue: ${err.message}`);
    }
    return;
  }
  throw new Error('Se esperaba una excepción y no se lanzó.');
}

export async function runAll() {
  const results = [];
  for (const { name, fn } of registry) {
    try {
      await fn();
      results.push({ name, ok: true });
    } catch (err) {
      if (err instanceof Skip) results.push({ name, ok: true, skipped: err.message });
      else results.push({ name, ok: false, error: err.message });
    }
  }
  return results;
}
