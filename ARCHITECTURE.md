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
| `js/views/` | Una vista por pantalla: inicio, conjugación, practicar, sesión, biblioteca, detalle, formulario, errores, progreso, importar, exportar, ajustes, bandeja, buscar, historial, sonidos, diario, supervivencia, mapa, objetivos, informe |
| `js/ui/` | Helpers de DOM (`h()`, nunca `innerHTML`), diálogos, descarga, tema, componentes comunes |
| `js/data/schema.js` | Constantes y límites del formato |
| `js/data/validate.js`, `migrations.js` | Validación estructural y migraciones de versión del formato |
| `js/data/db.js` | **Única** capa con IndexedDB: `get/getAll/put/remove/batch…` (`batch` es atómico) |
| `js/services/items.js` | CRUD, filtros, ids |
| `js/services/srs.js` | Repetición espaciada (SM-2 simplificado) |
| `js/services/answers.js`, `text.js` | Validación de respuestas (ortografía vs. gramática), diacríticos |
| `js/services/conjugation.js` | Seguimiento de conjugación: aciertos por persona y tiempo (desde las sesiones) y errores por repasar |
| `js/services/verbs.js` | Formas verbales: texto o variantes por género (pasado); aplana para ejercicios y arma la tabla de conjugación |
| `js/services/exercises.js` | Generación de ejercicios (recuerdo, ordenar, completar verbo, construir, conjugación por persona y, adaptados al dominio del elemento, elegir, emparejar, completar un ejemplo y dictado; ordenar frases con palabras de más tomadas de otras frases; y, en conjugación, elegir la forma entre otras de la propia tabla del verbo) |
| `js/services/mistakes.js`, `stats.js` | Errores (superados, temas débiles, evolución, recomendaciones) y estadísticas |
| `js/services/mastery.js` | Dominio por elemento: nivel calculado con reglas explícitas desde `reviews` |
| `js/services/activity.js` | Actividad real por día, semana y mapa de 5 semanas, calculada desde `sessions[].results` (no guarda nada) |
| `js/services/daily.js` | Reto del día (5 preguntas fijadas por la fecha local, sin racha) y sesión breve: generador determinista, mezcla por turnos y estado del día |
| `js/services/session.js` | Cola de pasos, sesiones interrumpibles, registro atómico de respuestas |
| `js/services/knowledge.js` | Mapa de conocimientos: respuestas de las sesiones, repasos y errores agrupados en 8 categorías |
| `js/services/goals.js` | Objetivos semanales y su avance (sin castigos) |
| `js/services/report.js` | Informe de aprendizaje (JSON, Markdown y resumen para ChatGPT) |
| `js/services/journal.js` | Diario: crear (original inmutable; tema, nivel y respuestas opcionales), corrección, correcciones del entrenador, errores marcados, cifras por entrada |
| `js/services/journal-topics.js` | Diario guiado: temas con preguntas, niveles de escritura, ayudas de nivel, inserción en el cursor (sin DOM) |
| `js/services/journal-verbs.js` | Banco de verbos del diario: verbos con presente, búsqueda y tipo (sin DOM; no genera formas) |
| `js/services/journal-dictionary.js` | Diccionario del diario: búsqueda en biblioteca y banco básico, guardar en el vocabulario (sin DOM) |
| `js/services/journal-checker.js` | Corrector del diario: reglas locales, prompt y lectura validada de la respuesta de ChatGPT, aplicar sugerencias aceptadas (sin DOM) |
| `js/services/journal-progress.js` | Progreso del diario: cifras, verbos usados, serie de palabras y comparación de entradas (sin DOM; solo lee) |
| `js/services/survival.js` | Supervivencia: categorías, agrupar situaciones, referencias y pasos de práctica; diálogos interactivos (un paso por turno del papel elegido, con el contexto anterior) |
| `js/services/importer.js`, `exporter.js`, `csv.js` | Importación (incluye líneas `polaco = español`), exportación y CSV |
| `js/services/inbox.js` | Bandeja: guardar, clasificar, aprobar (reutiliza `buildImportOps` del importador) y descartar |
| `js/services/changes.js` | Versiones anteriores de elementos (editar, reemplazar, eliminar, restaurar) |
| `js/services/search.js` | Búsqueda global (elementos y errores) |
| `js/services/backups.js` | Historial de backups, recordatorio y verificación sin restaurar |
| `js/services/speech.js`, `settings.js` | Voz (SpeechSynthesis: velocidades, detener) y preferencias (LocalStorage) |
| `js/services/pronunciation.js` | Datos de pronunciación (qué mostrar), división de frases por partes, sonidos y discriminación auditiva |
| `js/pwa/update.js`, `sw.js`, `manifest.webmanifest` | Service Worker, aviso de actualización, manifest |
| `tests/` | Pruebas sin dependencias (ver README) |

## Sistema de diseño («cuaderno de laboratorio»)

Solo CSS3 y la fuente de los títulos; sin frameworks ni recursos externos.

| Archivo | Contenido |
|---|---|
| `css/tokens.css` | **Único** lugar de colores, sombras, radios, espaciado, tipos y movimiento (variables CSS), con los modos claro y oscuro. Conserva los nombres antiguos (`--accent`, `--bg`…) como alias |
| `css/base.css` | `@font-face`, tipografía, cabecera de pantalla, navegación inferior, pantalla de arranque y avisos |
| `css/components.css` | Tarjetas, botones, formularios, chips, listas, progreso, ejercicios, reproductor, modales… |
| `css/fonts/` | Nunito variable (SIL OFL; licencia en `docs/licenses/`), solo latín y latín extendido (≈ 70 KB, precacheada) |

- **Color con criterio**: petróleo para identidad, navegación y botones normales; **coral solo para la acción principal de cada pantalla** (`.btn-cta`, y el botón flotante de alta); salvia para aciertos; amarillo para destacados; error siempre con texto. Una prueba lo comprueba (no se puede usar `--coral` en otros selectores).
- **Tipografía**: toda la interfaz en Nunito (redondeada, autoalojada; alternativa: fuente del sistema si no carga). Los campos de texto usan 17 px (Safari no hace zoom al enfocar).
- **Accesibilidad**: los pares de texto/fondo cumplen WCAG AA en claro y oscuro (`tests/design.test.js` los calcula); objetivos táctiles de 48 px o más; foco visible; `prefers-reduced-motion` respetado. Sin gradientes ni efectos de cristal.
- **Modo oscuro**: los dos bloques oscuros de `tokens.css` (automático y manual) deben ser idénticos; la prueba lo exige.
- **Auditoría de pulido** (prueba de interfaz sobre las 27 pantallas navegables): un solo `h1`; todo botón y enlace con nombre accesible; todo campo etiquetado; todo icono decorativo (`aria-hidden`) o etiquetado; sin estilos en línea salvo anchos/alturas calculados de barras (las vistas usan clases de utilidad: `.wrap`, `.center`, `.row-touch`, `.text-bad`, `.text-warn`); a lo sumo un botón coral por pantalla. Pruebas estáticas: ningún color suelto fuera de `tokens.css`, campos de 17 px (sin zoom en Safari), objetivos táctiles de ≥ 44 px, y `theme-color` (también con el tema forzado, ver `ui/theme.js`) igual al fondo de cada tema.
- **Acción principal en coral**: Guardar (formulario), Enviar a la bandeja / Revisar bandeja / Ver biblioteca (importar), Generar backup (exportar), Aprobar (bandeja), Practicar mis errores, Guardar objetivos, Copiar resumen, Actualizar ahora, Empezar (practicar, sonidos), Practicar (situación) y las de las etapas anteriores. Los modales usan petróleo para no sumar un segundo coral a la pantalla.
- **Experiencias de aprendizaje** (`ui/components.js` + `components.css`): *tarjeta de vocabulario* (`vocabCard`: palabra polaca en serif grande, traducción en petróleo, etiquetas de nivel y categoría, indicador de dominio y reproductor); *pronunciación* en un bloque propio (la aproximación para hispanohablantes destacada, sílabas con la tónica subrayada, IPA y notas, y siempre la advertencia de que es una ayuda); *ejercicios* con la pregunta en una tarjeta destacada, el botón coral en la acción principal de cada paso (Comprobar, Bien, Continuar, Entendido) y feedback con **icono + texto + color** (`feedbackHead`), nunca solo color; *reproductor* con indicador de reproducción (ecualizador animado) que se enciende con el evento `start` del sintetizador y se apaga al terminar o detener, ignorando el final tardío de una reproducción anterior; *indicador de dominio* (`masteryDots`: 4 puntos que solo representan el nivel ya calculado). Regla comprobada en la prueba de interfaz: **como máximo un botón coral por pantalla**.
- **Dashboard de Inicio** (`views/inicio.js`, lógica en `services/dashboard.js`, sin DOM): saludo según la hora local (días 5–11, tardes 12–20, noches 21–4) con el nombre opcional; nivel *declarado* (nunca estimado); **tarjeta principal** con la práctica recomendada y el único botón coral de la pantalla; objetivo semanal, tarjetas de repasos y errores, progreso general (anillo con «X de Y elementos dominados», sin porcentajes) y 6 accesos rápidos. La recomendación sigue reglas fijas y visibles: sesión a medias → errores sin resolver → repasos vencidos → contenido nuevo (respetando el ajuste de nuevos por sesión) → práctica de frases → añadir contenido. El botón empieza esa sesión directamente (si no hay nada que practicar, avisa y lleva a Practicar). En pantallas anchas las tarjetas pasan a dos columnas.
- **Nombre del usuario**: ajuste opcional (`settings.name`, hasta 40 caracteres, sin caracteres de control, insertado siempre como texto). Vive solo en el dispositivo (LocalStorage): **no viaja en los backups, no se aplica desde un archivo importado y no aparece en el informe**.
- **Marca e iconos**: isotipo propio (globo de conversación con la «ł», la letra polaca que no existe en español) en `logoMark()` (`js/ui/dom.js`), repetido en la pantalla de arranque (`index.html`) y en los iconos PNG que genera `tools/make-icons.mjs` (una prueba comprueba que coinciden y que los PNG respetan la paleta). Nombre «Polski Lab» con «Polski» en peso medio y «Lab» en negrita petróleo. Set propio de 20 iconos de línea (rejilla de 24 px, trazo 1,75): `ICON_NAMES`.
- **Navegación**: un único `<nav id="nav">`. Móvil y tablet: barra inferior fija con icono y etiqueta, la pestaña activa en una píldora, con zona segura inferior. Desde **1024 px**: barra lateral izquierda (`--rail-w`) con la marca, las 5 secciones y los accesos secundarios (buscar, diario, supervivencia, sonidos, mapa y objetivos, ajustes), que solo existen en el DOM para ese diseño (`display: none` antes). El contenido se centra con `--content-w` (640 / 720 / 920 px). Las sesiones a pantalla completa quitan la navegación (`body.no-nav`). Las cabeceras de pantalla son fijas arriba.
- Los nombres de clase no cambian: las vistas y las pruebas siguen igual. Cambiar la apariencia = tocar `tokens.css` (o `components.css`).

## Decisiones

- **Almacenes IndexedDB** (`DB_VERSION` 2): `items` (`id`), `reviews` (`itemId`), `mistakes`, `sessions`, `meta`, y desde la v2 `inbox` (bandeja, estado de trabajo, no se exporta), `journal` (diario, aún sin pantalla) y `changes` (versiones anteriores). La actualización 1→2 solo **añade** almacenes: los datos existentes no se tocan (hay una prueba que abre una base v1 con datos). Los registros se guardan tal cual, incluidos campos desconocidos. La versión de IndexedDB (`DB_VERSION`) es independiente del `schemaVersion` del JSON; `upgrade` solo crea lo que falta.
- **Atomicidad**: importar, restaurar, aprobar desde la bandeja, editar/eliminar un elemento (con su versión anterior) y responder un ejercicio escriben con `db.batch` (una transacción).
- **Esquema JSON v2** (`schemaVersion` 2): añade `favorite`, `journal` y `changes`; migración 1→2 en `migrations.js` (ver DATA_FORMAT §7).
- **Pantallas nuevas dentro de las 5 pestañas**: Bandeja, Historial y búsqueda cuelgan de Biblioteca/Inicio; no se añaden pestañas.
- **Errores**: no se borran; se marcan como resueltos. Borrar un elemento conserva sus errores.
- **Dominio por elemento**: nunca se guarda ni se expresa en porcentajes; `masteryOf(review)` devuelve un nivel (nuevo, olvidado, en aprendizaje, consolidando, dominado) con su motivo y conteos reales, según las reglas de `MASTERY_RULES`, que la pantalla del elemento muestra tal cual («Cómo se calcula»). «Dominado» = intervalo ≥ 21 días (el mismo criterio que pasa un elemento a «aprendido») y ≥ 3 aciertos seguidos. Los contadores `correctCount`/`incorrectCount` evitan depender del historial recortado a 50.
- **Errores**: cada uno registra cómo se detectó (`detection`): esperado, regla simple, usuario o externo. «Superado» = 3 aciertos seguidos posteriores (`overcomeAt`); coexiste con `resolved` (marcado a mano o al acertar en la práctica de errores). Resolver y superar se combinan en una sola escritura por error. La prioridad de repaso suma los errores sin resolver del elemento (máx. 5).
- **Transformar frases** (`transform`): cambio de pronombre, tiempo y número generados solo a partir de datos documentados de la biblioteca (tablas de conjugación, `plural`), y ejercicios documentados con categoría «transformaciones». Solo contenido no pendiente. Género, preguntas y adaptaciones **no** se generan por reglas.
- **Clasificación de errores**: la app sugiere una categoría y el usuario la confirma o cambia con un toque (la morfología polaca no se puede inferir de forma fiable).
- **Duplicados**: `duplicateKey` = tipo + polaco sin diacríticos ni mayúsculas. No hay índice en IndexedDB: se calcula en memoria (≤ 5000 elementos).
- **Service Worker**: estrategia *network-first*: con conexión se pide siempre lo último a la red (`cache: 'no-cache'`) y se actualiza la copia local; sin conexión (o red lenta, 4 s) se sirve la copia guardada. La instalación precachea con `cache: 'reload'` para no copiar versiones viejas de la caché HTTP de GitHub Pages. Caché versionada (`VERSION` en `sw.js`), sin `skipWaiting` automático (se avisa y el usuario actualiza) y sin tocar IndexedDB: actualizar la app no pierde datos. **Al cambiar la lista de archivos hay que mantener `PRECACHE` (una prueba lo verifica) y conviene subir `VERSION`.**
- **Pronunciación**: Web Speech API con la voz polaca (`pl-PL`) del dispositivo; si no hay, el reproductor lo dice (nunca se finge audio) y la app sigue funcionando. Velocidades 0,5× / 0,75× / 1× mediante `utterance.rate`; **no se toca `pitch`**. La velocidad elegida se guarda en `settings.speechRate` (viaja en el backup; `voiceURI` no, por ser del dispositivo). El comportamiento de `rate` varía entre iOS, Android y escritorio y debe probarse en el dispositivo real; el audio grabado (`audio_source`) queda como alternativa futura para una lentitud más natural. `audioPlayer` (reproductor completo) se usa en los elementos principales y `speakButton` (compacto, misma velocidad) en listas.
- **Sin pronunciaciones inventadas**: la aproximación, las sílabas, el IPA y la sílaba tónica son datos aportados (formulario, ChatGPT o paquetes); la app solo los muestra, con la advertencia de que son una ayuda. «Repetir por partes» divide el texto mecánicamente (puntuación y grupos de 3 palabras), no fonéticamente.
- **Evitar `Element.append` con `null`**: escribe «null» en pantalla. En las vistas se usa `add()` / `h()` de `ui/dom.js`; la prueba de interfaz falla si aparece «null», «undefined» o «[object» en alguna pantalla.
- **Diario**: el original es inmutable por diseño (el servicio rechaza cambiarlo, no lo ignora en silencio; importar tampoco lo sobrescribe). La corrección es un campo aparte que escribe la persona; la corrección nunca se aplica sola: «Corregir mi texto» propone sugerencias (reglas locales verificables o una respuesta pegada de ChatGPT, sin API ni envío automático) que la persona acepta o rechaza una a una; se guarda como `corrected` e historial `corrections`, y el original no cambia. «Comparar a lo largo del tiempo» se limita a cifras reales por entrada (frases, palabras, palabras distintas, errores marcados) y a la vista lado a lado original/corregida; sin puntuaciones. Borrar una entrada pide confirmación y conserva los errores marcados. El borrador sin guardar se guarda en LocalStorage (solo comodidad).
- **Supervivencia sin módulo de datos nuevo**: una situación es un `type: "situation"` con su `data` (ver DATA_FORMAT.md); el contenido vive en paquetes importables, no en el código. La práctica de una situación (`mode: "situation"`) pone el vocabulario pendiente como tarjetas nuevas, el conocido como recuerdo y luego sus ejercicios documentados. Las situaciones sin `es` no entran en el repaso general (`canRecall` exige `pl` y `es`).
- **Diálogos interactivos** (`mode: "dialogue"`): salen de `data.dialogues` de la situación (no hay datos nuevos). La persona elige su papel y responde sus turnos ordenando, eligiendo entre otras líneas reales de la situación o escribiendo; la otra parte se muestra en burbujas y se puede escuchar. Un turno **no toca repasos ni crea errores** (no es un elemento de la biblioteca: un error sin elemento no podría resolverse) pero cuenta en el mapa (construcción de frases) y en la actividad; el resumen muestra las respuestas falladas. Punto de extensión para una conversación libre futura (p. ej. con IA): sería otro origen de líneas; hoy no existe.\n- **Mapa de conocimientos**: se calcula, no se guarda. Las respuestas salen de las sesiones (cada resultado se asocia a su ejercicio por `results[].index` → `queue[].exercise`): conjugaciones (cambio de pronombre/tiempo y rellenar verbos), construcción de frases (ordenar/construir y frases), verbos, pronombres (palabras de clase «pronombre» o categoría/etiqueta «pronombres»), vocabulario y comprensión («Escuchar y elegir», que se guarda como sesión `listen`). Género y casos solo cuentan los errores marcados, porque ningún ejercicio los mide todavía. Cada indicador se muestra con su base («12 de 40») y con menos de 5 respuestas se dice «sin datos suficientes». No mide el nivel real de polaco.
- **Objetivos semanales**: guardados en `settings.goals` (viajan en el backup). Una sesión cuenta con al menos una respuesta esa semana (aunque se interrumpa); los minutos son una estimación del tiempo activo (primera respuesta 30 s, pausas recortadas a 2 min) y se comparan con sesiones × minutos, así que una sesión corta suma en vez de «fallar»; reforzar un tema = 5 o más respuestas esa semana. Sin rachas obligatorias, deudas ni mensajes de alarma.
- **Informe**: nunca estima niveles (usa el declarado en Ajustes), no incluye el diario ni las notas, y las recomendaciones son reglas simples sobre datos reales (repasos vencidos, elementos olvidados, categoría más floja entre las medidas, categorías sin datos, días sin practicar, diario).
- **Evolución planificada**: [docs/PROPUESTA_EVOLUCION.md](docs/PROPUESTA_EVOLUCION.md) (aprobada; se implementa por etapas).
