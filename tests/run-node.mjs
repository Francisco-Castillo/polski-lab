// Ejecución opcional de las pruebas con Node (solo herramienta de desarrollo):
//   node tests/run-node.mjs
// Node no trae IndexedDB. Para ejecutar también las pruebas de persistencia, apunta
// FAKE_IDB al módulo "fake-indexeddb/auto" instalado fuera del proyecto; sin él, esas
// pruebas se omiten (siempre corren completas en tests/index.html, en el navegador).
import { pathToFileURL } from 'node:url';

if (!globalThis.indexedDB && process.env.FAKE_IDB) await import(pathToFileURL(process.env.FAKE_IDB).href);

const { runAll } = await import('./runner.js');
await import('./all.js');

const results = await runAll();
for (const r of results) {
  if (r.skipped) console.log(`- ${r.name} (omitida: ${r.skipped})`);
  else console.log(`${r.ok ? '✓' : '✗'} ${r.name}${r.ok ? '' : `\n    ${r.error}`}`);
}
const failed = results.filter((r) => !r.ok).length;
const skipped = results.filter((r) => r.skipped).length;
console.log(`\n${results.length - failed - skipped}/${results.length} correctas, ${skipped} omitidas, ${failed} fallidas`);
process.exit(failed ? 1 : 0);
