# Arquitectura

PWA de JavaScript vanilla con módulos ES, sin build ni dependencias. Se publica tal cual en GitHub Pages.

```
UI (views/, ui/)  →  Servicios (services/, sin DOM)  →  Persistencia (data/db.js)
```

Cada capa solo depende de la inferior. La lógica de negocio no toca el DOM y el resto de la app no conoce IndexedDB.

## Carpetas

| Ruta | Responsabilidad |
|---|---|
| `index.html`, `css/` | Shell, estilos (tokens claro/oscuro, componentes, mobile first) |
| `js/main.js`, `js/router.js`, `js/app.js` | Arranque, navegación por hash con carga bajo demanda, contexto (`ctx.db`) |
| `js/views/` | Una vista por pantalla: inicio, practicar, sesión, biblioteca, detalle, formulario, errores, progreso, importar, exportar, ajustes |
| `js/ui/` | Helpers de DOM (`h()`, nunca `innerHTML`), diálogos, descarga, tema, componentes comunes |
| `js/data/schema.js` | Constantes y límites del formato |
| `js/data/validate.js`, `migrations.js` | Validación estructural y migraciones de versión del formato |
| `js/data/db.js` | **Única** capa con IndexedDB: `get/getAll/put/remove/batch…` (`batch` es atómico) |
| `js/services/items.js` | CRUD, filtros, ids |
| `js/services/srs.js` | Repetición espaciada (SM-2 simplificado) |
| `js/services/answers.js`, `text.js` | Validación de respuestas (ortografía vs. gramática), diacríticos |
| `js/services/exercises.js` | Generación de ejercicios (recuerdo, ordenar, completar verbo, construir) |
| `js/services/mistakes.js`, `stats.js` | Errores y estadísticas |
| `js/services/session.js` | Cola de pasos, sesiones interrumpibles, registro atómico de respuestas |
| `js/services/importer.js`, `exporter.js`, `csv.js` | Importación, exportación y CSV |
| `js/services/speech.js`, `settings.js` | Pronunciación (SpeechSynthesis) y preferencias (LocalStorage) |
| `js/pwa/update.js`, `sw.js`, `manifest.webmanifest` | Service Worker, aviso de actualización, manifest |
| `tests/` | Pruebas sin dependencias (ver README) |

## Decisiones

- **Almacenes IndexedDB**: `items` (`id`), `reviews` (`itemId`), `mistakes`, `sessions`, `meta`. Los registros se guardan tal cual, incluidos campos desconocidos. La versión de IndexedDB (`DB_VERSION`) es independiente del `schemaVersion` del JSON; `upgrade` solo crea lo que falta.
- **Atomicidad**: importar, restaurar y responder un ejercicio escriben con `db.batch` (una transacción).
- **Errores**: no se borran; se marcan como resueltos. Borrar un elemento conserva sus errores.
- **Clasificación de errores**: la app sugiere una categoría y el usuario la confirma o cambia con un toque (la morfología polaca no se puede inferir de forma fiable).
- **Duplicados**: `duplicateKey` = tipo + polaco sin diacríticos ni mayúsculas. No hay índice en IndexedDB: se calcula en memoria (≤ 5000 elementos).
- **Service Worker**: estrategia *network-first*: con conexión se pide siempre lo último a la red (`cache: 'no-cache'`) y se actualiza la copia local; sin conexión (o red lenta, 4 s) se sirve la copia guardada. La instalación precachea con `cache: 'reload'` para no copiar versiones viejas de la caché HTTP de GitHub Pages. Caché versionada (`VERSION` en `sw.js`), sin `skipWaiting` automático (se avisa y el usuario actualiza) y sin tocar IndexedDB: actualizar la app no pierde datos. **Al cambiar la lista de archivos hay que mantener `PRECACHE` (una prueba lo verifica) y conviene subir `VERSION`.**
- **Pronunciación**: solo con voz polaca del dispositivo; si no hay, se explica cómo instalarla.
