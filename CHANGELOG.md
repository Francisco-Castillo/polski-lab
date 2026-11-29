# Changelog

## [Sin publicar]

### Etapa 5 — Seguimiento
- **Mapa de conocimientos** (Progreso → Mapa): 8 categorías (vocabulario, pronombres, verbos, conjugaciones, género, casos, construcción de frases, comprensión) con indicadores basados en respuestas, repasos y errores reales, siempre con su base y «sin datos suficientes» por debajo de 5 respuestas. Detalle por categoría: dominados, pendientes, errores frecuentes, evolución de 6 semanas y próximos ejercicios. Aclara que mide la práctica, no el nivel real.
- **Objetivos semanales** (Progreso → Objetivos): sesiones, minutos activos (estimados), temas para reforzar, entradas de diario; todo opcional y sin castigos (cada semana empieza de cero). Avance en Inicio y en la pantalla de objetivos. Se guardan en los ajustes y viajan en el backup.
- **Informe de aprendizaje** (Progreso → Informe): resumen para pegar en ChatGPT, Markdown y JSON (`polski-lab-report`, solo lectura). Nivel declarado por la persona en Ajustes (la app no lo estima); sin texto del diario ni notas.
- «Escuchar y elegir» ahora se registra como sesión terminada (mode `listen`) para que cuente en el mapa y los objetivos; no cambia los repasos. Ajustes exportables: `declaredLevel` y `goals`. Service Worker `v9`.

### Etapa 4 — Producción: diario y modo supervivencia
- **Diario personal** (Practicar → Diario): entradas de 3 a 5 frases recomendadas (sin imponerlas) con fecha; el texto original se guarda tal cual y no se puede modificar. Versión corregida y explicaciones aparte, marcar errores (van a Errores con `journalId`, detección «user»), vista lado a lado original/corregida, listado cronológico con cifras reales por entrada, borrador sin guardar, eliminar con confirmación. Exportación JSON y Markdown; búsqueda global incluye el diario.
- **Modo supervivencia** (Practicar → Supervivencia): 9 categorías, situaciones con contexto, expresiones frecuentes (con audio), vocabulario relacionado, ejemplos, diálogos y práctica propia. Bloque `data` de `situation` validado (opcional, compatible).
- **Paquete de ejemplo A1** (`docs/packs/supervivencia-a1.json`): 9 situaciones, 47 palabras y 20 ejercicios, que se envía a la bandeja. **Es un borrador sin revisar** (etiqueta `borrador-sin-revisar`, aviso en pantalla y «Ya lo revisé»); no trae aproximaciones de pronunciación.
- Importar muestra el número de entradas de diario. Service Worker `v8`.

### Etapa 3 — Consolidación
- **Dominio por elemento** (detalle): nivel con su motivo, aciertos, fallos, aciertos seguidos, último/próximo repaso, historial y reglas visibles. Sin porcentajes; se calcula, no se guarda. Contadores acumulados `correctCount`/`incorrectCount` en `reviews` (opcionales; los repasos antiguos se completan desde su historial).
- **Errores enriquecidos**: `detection` (esperado, regla simple, usuario o externo), `exerciseKind`, `explanation` editable, `overcomeAt` (superado tras 3 aciertos seguidos) y `journalId`. Pantalla Errores: temas débiles con tendencia y práctica recomendada, evolución semanal, pestañas Activos / Resueltos / Superados.
- **Transformar frases** (Practicar): cambio de pronombre, tiempo y número generados desde las tablas de conjugación y plurales documentados, más ejercicios documentados con categoría «transformaciones».
- La prioridad de repaso tiene en cuenta los errores sin resolver del elemento.
- Prueba de interfaz: la ronda «Escuchar y elegir» era aleatoria y podía no generar fallos; ahora es determinista. Service Worker `v7`.

### Etapa 2 — Pronunciación y entrenamiento auditivo
- **Reproductor** (`audioPlayer`): escuchar/repetir, detener, velocidades 0,5× · 0,75× · 1× (se recuerda), repetir por partes. Voz `pl-PL` del dispositivo; sin voz polaca lo indica en lugar de simular audio. No se modifica el tono.
- **Datos de pronunciación opcionales** (`pronunciation_*`, `syllable_breakdown`, `stressed_syllable`, `audio_source`; admiten null) en palabras, frases, verbos y ejemplos: validación, formulario, detalle y conservación al importar/exportar. Sin cambio de `schemaVersion` (campos opcionales). Nada se genera automáticamente.
- **Sonidos polacos** (Practicar → Sonidos): los 15 sonidos con su contenido (apuntes de categoría «sonidos»), palabras de tu biblioteca que los contienen y «Escuchar y elegir» con pares de `minimalPairs` (los fallos se registran como errores de comprensión).
- **En los ejercicios**: escuchar antes de responder cuando no revela la respuesta, y después de responder escuchar (lento o por partes) y comparar con la aproximación escrita.
- Corrección: Ajustes mostraba «null» sin voz polaca. Nueva comprobación en la prueba de interfaz contra textos «null»/«undefined»/«[object».
- Ajustes exportables: `speechRate`. Service Worker `v6`.

### Etapa 1 — Base v2 y gestión del conocimiento
- **Formato `schemaVersion` 2** con migración 1→2 (los backups v1 se siguen importando): campo opcional `favorite`, colecciones `journal` y `changes` en backups. `DB_VERSION` 2 añade los almacenes `inbox`, `journal` y `changes` sin tocar datos existentes.
- **Bandeja de entrada**: «Enviar a la bandeja» desde Importar; revisar, clasificar, aprobar o descartar elemento a elemento (los conflictos exigen decisión). Importación de líneas `polaco = español`.
- **Historial de cambios**: se guarda la versión anterior al editar contenido, reemplazar al importar o eliminar; restaurar desde el detalle o desde Biblioteca → Historial (también recupera elementos eliminados).
- **Búsqueda global** (elementos y errores, sin diacríticos) con filtros; favoritos; filtros de biblioteca por origen, nivel, etiqueta y fecha.
- **Backups**: historial de copias, recordatorio configurable en Inicio (solo con cambios sin respaldar), verificación de un backup sin restaurar, botón para proteger el almacenamiento. El backup completo incluye diario y versiones anteriores.
- Service Worker `v5`. Las pruebas del Service Worker siguen la `VERSION` de `sw.js`.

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
