// Utilidades compartidas por las pruebas.
import { Skip } from './runner.js';
import { createDb } from '../js/data/db.js';

let counter = 0;

/** Base de datos nueva y aislada. Omite la prueba si no hay IndexedDB. */
export async function freshDb() {
  if (!globalThis.indexedDB) throw new Skip('sin IndexedDB (ejecuta en el navegador o con FAKE_IDB)');
  return createDb(`polski-test-${Date.now()}-${counter++}`);
}

export const iso = (s) => new Date(s).toISOString();
