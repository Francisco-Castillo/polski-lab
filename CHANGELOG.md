# Changelog

## [Sin publicar]

### Service Worker v4: Safari ya no se queda con código viejo
- Estrategia network-first con respaldo en caché para uso sin conexión; instalación con `cache: 'reload'` y búsqueda solo en la caché actual. Pruebas que ejecutan el código real de `sw.js` con un entorno simulado.

### Ajustes: versión y actualización manual
- Ajustes muestra la versión activa de la app (la informa el Service Worker) y un botón «Buscar actualización» / «Actualizar ahora». Service Worker `v3`.
- Corrección: textos «null» y «[object HTMLDivElement]» en la sesión de práctica (helper `add()`).

### Fase 1 — Formato de datos
- Formato de intercambio JSON `schemaVersion: 1` (`DATA_FORMAT.md`), validación por ruta (`validate.js`) y mecanismo de migraciones (`migrations.js`).

### Fase 2 — Persistencia y contenidos
- `js/data/db.js` (IndexedDB con transacciones atómicas `batch`) y `js/services/items.js` (CRUD, filtros, búsqueda sin diacríticos).

### Fase 3 — App y PWA
- Shell mobile first con navegación inferior, tema claro/oscuro, manifest, iconos, Service Worker versionado con aviso de actualización y pantalla de arranque propia.

### Fase 4 — Biblioteca
- Listado con búsqueda y filtros, detalle (conjugaciones, ejemplos, estado, notas, etiquetas), alta/edición y borrado con confirmación.

### Fase 5 — Importar y exportar JSON
- Importación con validación, migración, detección de duplicados y conflictos, vista previa, selección por categoría, confirmación e informe. Restauración completa con backup previo.
- Exportación: biblioteca, tipos, categoría, errores, progreso y backup completo con huella SHA-256. Prompt reutilizable para ChatGPT.
- Campo opcional compatible `data.minimalPairs` en palabras (sin cambio de versión del esquema).

### Fases 6 a 11
- Repetición espaciada, práctica de recuperación, entrenador de errores, constructor de frases, sesión de estudio interrumpible, pronunciación y progreso.

### Fase 12 — CSV y Markdown
- Exportación e importación CSV (vocabulario y frases); exportación Markdown de apuntes.

### Fase 13 — Cierre
- Documentación (ARCHITECTURE, IMPORT_EXPORT, README) y pruebas de regresión.
