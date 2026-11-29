// Capa de persistencia: único módulo que conoce IndexedDB.
// El resto de la app usa esta API (get, getAll, put, batch…) sin tocar IndexedDB.
// La versión de IndexedDB (DB_VERSION) es independiente del schemaVersion del JSON.

export const DB_NAME = 'polski-lab';
export const DB_VERSION = 2;

const STORES = {
  items: { keyPath: 'id', indexes: ['type', 'category', 'status', 'source'] },
  reviews: { keyPath: 'itemId', indexes: ['dueAt'] },
  mistakes: { keyPath: 'id', indexes: ['itemId', 'category', 'at'] },
  sessions: { keyPath: 'id', indexes: ['startedAt'] },
  meta: { keyPath: 'key', indexes: [] },
  // v2: bandeja de entrada, diario y versiones previas de elementos.
  inbox: { keyPath: 'id', indexes: ['status', 'batchId'] },
  journal: { keyPath: 'id', indexes: ['date'] },
  changes: { keyPath: 'id', indexes: ['itemId', 'at'] },
};
export const STORE_NAMES = Object.keys(STORES);

export class StorageError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'StorageError';
    this.cause = cause;
  }
}

function friendly(err) {
  if (err instanceof StorageError) return err;
  if (err?.name === 'QuotaExceededError') {
    return new StorageError('No hay espacio suficiente para guardar los datos. Exporta un backup y libera espacio.', err);
  }
  return new StorageError(`Error de almacenamiento local: ${err?.message ?? err}`, err);
}

// Solo crea lo que falta: así las versiones futuras pueden añadir stores o índices
// sin tocar los datos existentes.
function upgrade(db, tx) {
  for (const [name, def] of Object.entries(STORES)) {
    const store = db.objectStoreNames.contains(name)
      ? tx.objectStore(name)
      : db.createObjectStore(name, { keyPath: def.keyPath });
    for (const idx of def.indexes) {
      if (!store.indexNames.contains(idx)) store.createIndex(idx, idx, { unique: false });
    }
  }
}

/** Abre (y crea/actualiza si hace falta) la base. Devuelve la API de persistencia. */
export function createDb(name = DB_NAME, idb = globalThis.indexedDB) {
  if (!idb) return Promise.reject(new StorageError('Este navegador no permite almacenamiento local (IndexedDB).'));

  return new Promise((resolve, reject) => {
    let req;
    try {
      req = idb.open(name, DB_VERSION);
    } catch (err) {
      return reject(friendly(err));
    }
    req.onupgradeneeded = () => upgrade(req.result, req.transaction);
    req.onblocked = () => reject(new StorageError('La base de datos está bloqueada por otra pestaña. Ciérrala e inténtalo de nuevo.'));
    req.onerror = () => reject(friendly(req.error));
    req.onsuccess = () => resolve(buildApi(req.result));
  });
}

function buildApi(db) {
  const run = (stores, mode, fn) => new Promise((resolve, reject) => {
    let tx;
    try {
      tx = db.transaction(stores, mode);
    } catch (err) {
      return reject(friendly(err));
    }
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(friendly(tx.error));
    tx.onabort = () => reject(friendly(tx.error));
    try {
      result = fn(tx);
    } catch (err) {
      try { tx.abort(); } catch { /* ya abortada */ }
      reject(friendly(err));
    }
  });

  const read = async (store, fn) => {
    let req;
    await run(store, 'readonly', (tx) => { req = fn(tx.objectStore(store)); });
    return req.result;
  };

  return {
    get: (store, key) => read(store, (s) => s.get(key)),
    getAll: (store) => read(store, (s) => s.getAll()),
    getAllByIndex: (store, index, value) => read(store, (s) => s.index(index).getAll(value)),
    count: (store) => read(store, (s) => s.count()),
    put: (store, value) => run(store, 'readwrite', (tx) => { tx.objectStore(store).put(value); }),
    remove: (store, key) => run(store, 'readwrite', (tx) => { tx.objectStore(store).delete(key); }),
    clear: (store) => run(store, 'readwrite', (tx) => { tx.objectStore(store).clear(); }),

    /**
     * Aplica varias operaciones de forma atómica (todo o nada).
     * ops: [{ store, op: 'put', value } | { store, op: 'delete', key } | { store, op: 'clear' }]
     */
    batch(ops) {
      const stores = [...new Set(ops.map((o) => o.store))];
      if (!stores.length) return Promise.resolve();
      return run(stores, 'readwrite', (tx) => {
        for (const o of ops) {
          const s = tx.objectStore(o.store);
          if (o.op === 'put') s.put(o.value);
          else if (o.op === 'delete') s.delete(o.key);
          else if (o.op === 'clear') s.clear();
          else throw new StorageError(`Operación desconocida: ${o.op}`);
        }
      });
    },

    close: () => db.close(),
  };
}
