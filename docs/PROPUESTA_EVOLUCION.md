# Propuesta de evolución de Polski Lab (borrador para aprobación)

Estado: **APROBADA (28-nov-2026, con las opciones recomendadas en D1–D7).** Se implementa por etapas; E1 a E5 implementadas (ver CHANGELOG). Este documento no sustituye a `DATA_FORMAT.md`, `ARCHITECTURE.md` ni `IMPORT_EXPORT.md`; cuando se apruebe cada etapa, su contenido se traslada a ellos (junto con migraciones y pruebas), tal como exige CLAUDE.md §5 y §11.

Cubre: la ampliación funcional (18 puntos) y el anexo «Pronunciación y entrenamiento auditivo».

---

## 1. Punto de partida: lo que ya existe

La app actual (Fases 1–13 del CHANGELOG, ~4300 líneas) ya cubre buena parte de lo pedido. Conviene no reimplementarlo:

| Pedido | Estado real hoy |
|---|---|
| Biblioteca (word, phrase, verb, grammar, exercise, note, situation) | **Hecho**: CRUD, filtros por tipo/categoría/nivel/estado, búsqueda sin diacríticos solo dentro de la biblioteca |
| Importar JSON/CSV/pegado, validar, duplicados, conflictos, vista previa, confirmación, informe | **Hecho**, pero la vista previa es **efímera**: no hay bandeja persistente |
| Exportar (biblioteca, tipos, categoría, errores, progreso, backup, CSV, Markdown) + checksum | **Hecho** |
| Restaurar backup (operación distinta, con backup previo) | **Hecho** |
| Repetición espaciada | **Hecho** (SM-2 simplificado, prioridad por vencimiento/fallos). `review.history` guarda solo los últimos 50 resultados |
| Errores (8 categorías, resolver, frecuentes) | **Parcial**: faltan explicación, tipo de detección, historial por tema, conversión a ejercicios de refuerzo |
| Constructor de frases (translate, build, order, fill) con diacríticos | **Parcial**: faltan transformaciones (pronombre, género, número, pregunta) |
| Pronunciación | **Mínimo**: botón 🔊 con `rate` fijo 0,9, voz pl-PL del dispositivo, mensaje si no hay voz. Sin control de velocidad ni datos de pronunciación (solo `data.pronunciation` como texto libre) |
| Backup: fecha del último y aviso | **Parcial**: existen `lastBackupAt` y `daysSinceBackup`; falta historial de copias y recordatorio visible |
| Progreso | **Parcial**: conteos por estado, racha, precisión semanal, errores por categoría |
| Objetivos, diario, mapa de conocimientos, informe ChatGPT, modo supervivencia, traductor inverso, búsqueda global, favoritos, historial de cambios | **No existe** |

Decisiones previas que **se respetan** sin cambio: arquitectura en 3 capas (UI → servicios sin DOM → `db.js`), JS vanilla sin dependencias, `db.batch` atómico, errores que no se borran, `duplicateKey`, Service Worker network-first, campos desconocidos preservados, migraciones explícitas.

---

## 2. Qué incorporar y qué posponer

### Incorporar (por valor pedagógico / riesgo bajo)

1. **Pronunciación** (anexo): reproductor con 3 velocidades, datos opcionales de pronunciación, entrenamiento de sonidos, integración en ejercicios.
2. **Learning Inbox persistente** (revisar y aprobar por elemento, sin perder la vista previa actual).
3. **Búsqueda global** (biblioteca + errores + diario), favoritos, etiquetas (ya existe `tags`; falta UI de gestión).
4. **Historial de cambios acotado**: solo guarda la versión *anterior* cuando un elemento se edita o se reemplaza en una importación. Es protección contra pérdida de datos, no un sistema de versiones completo.
5. **Dominio por elemento** y **errores enriquecidos** con refuerzo automático.
6. **Diario**, **traductor inverso** (como nuevos tipos de ejercicio sobre el generador existente), **modo supervivencia** (como paquetes de contenido, ver §5.3).
7. **Mapa de conocimientos**, **objetivos semanales**, **informe para ChatGPT**.
8. **Historial de backups + recordatorio**.

### Posponer (y por qué)

| Funcionalidad | Motivo |
|---|---|
| Cualquier integración de IA (corrección, conversación, diario) | Fuera del MVP por indicación. Solo se deja un punto de extensión (§4.5) |
| Comprensión auditiva avanzada | Depende de audio real; se evalúa tras la etapa de pronunciación |
| Audios grabados / archivos de audio propios | Obliga a guardar blobs, subir el tamaño de los backups y superar el límite de 5 MB del formato. Se reserva el campo `audio_source` pero no se implementa |
| Importar «texto estructurado» libre | Un parser de texto libre es frágil. Propuesta: aceptar solo el formato de líneas `polaco = español` (y CSV, que ya existe) |
| Importar Markdown | Ya avisa que no se admite; sin demanda concreta |
| Historial de cambios completo con restauración por campo | Complejidad alta; basta guardar la versión previa |
| Generar IPA, sílabas o acento por reglas | Prohibido por el anexo («no generar aproximaciones mediante reglas improvisadas»). Solo se **almacenan** datos aportados |
| Motor TTS propio (eSpeak/Piper en WASM) | Peso (MB), voz robótica o licencias; ver §3.1 |
| Comparar entradas del diario «a lo largo del tiempo» con métricas | Primero lista cronológica y vista lado a lado original/corregida |

---

## 3. Módulo de Pronunciación (anexo)

### 3.1 Reproductor y velocidades — investigación técnica

Opciones evaluadas para velocidad reducida **sin alterar el tono**:

| Alternativa | Natural a 0,5× | Offline | Coste | Veredicto |
|---|---|---|---|---|
| **Web Speech API `utterance.rate`** | Depende de la voz: las voces del sistema (iOS/Android) suelen conservar el tono; algunas pierden calidad por debajo de ~0,6 | Sí, con voz instalada | Cero | **Primera opción** (lo pide el anexo) |
| Audio grabado + `HTMLMediaElement.playbackRate` | Sí: los navegadores aplican `preservesPitch` por defecto | Sí | Requiere grabar/almacenar audio | Mejor calidad; **pospuesto** (campo `audio_source` reservado) |
| TTS neuronal en WASM (Piper) | Buena | Sí, tras descarga | Decenas de MB, dependencia, mantenimiento | Descartado por CLAUDE.md §2 |
| TTS online gratuito/de pago | — | No | Rompe «sin APIs ni servidores externos» | Descartado |
| `pitch` manual para «compensar» | — | — | — | **No se usa**: nunca se toca `pitch` (queda en 1) |

**Limitación que debo advertir:** el comportamiento de `rate` (especialmente 0,5) **varía entre iOS, Android y escritorio** y no puedo verificarlo desde aquí. La velocidad 0,5× solo se considerará aceptable tras probarla en el iPhone del usuario; si suena distorsionada, se documenta y se evalúa el audio grabado.

**Diseño:**

- `js/services/speech.js` (ya existente) se amplía: `speak(text, { rate })` con `rate ∈ {0.5, 0.75, 1}`, `stop()`, `replay()` (guarda el último texto). `pitch` no se establece.
- La velocidad elegida se guarda en `settings.speechRate` (LocalStorage; se incluye en `EXPORTABLE_KEYS` al ser preferencia de aprendizaje, no del dispositivo; `voiceURI` sigue sin exportarse).
- Un único componente `audioPlayer(text, opts)` en `ui/components.js` sustituye a `speakButton`: ▶ reproducir/repetir, ■ detener, selector 0,5 · 0,75 · 1× (botones táctiles ≥ 44 px). Se usa donde hoy aparece `speakButton` (sesión, detalle, ejemplos, respuestas).
- **Honestidad de disponibilidad**: el reproductor solo se muestra activo si hay voz `pl-*`. Sin voz: se muestra el mensaje existente (cómo instalarla) y todo lo demás sigue funcionando. Nunca se simula audio.
- `pronunciation_available` es una afirmación **del contenido** (¿hay datos de pronunciación?); la disponibilidad de audio es una comprobación **en tiempo de ejecución** del dispositivo. Son cosas distintas y se mantienen separadas.

### 3.2 Datos de pronunciación

Campos del anexo, todos **opcionales y admiten `null`**, a nivel del elemento (`word`, `phrase`, `verb`, y también en cada `example`):

```json
{
  "id": "vocab-dziekuje", "type": "word", "pl": "Dziękuję", "es": "Gracias",
  "pronunciation_available": true,
  "pronunciation_language": "es",
  "pronunciation_approx_es": "yen-KU-ye",
  "pronunciation_ipa": "/d͡ʑɛŋˈku.jɛ/",
  "syllable_breakdown": ["dzię", "ku", "ję"],
  "stressed_syllable": 2,
  "pronunciation_notes": "«dzi» suena como una «y» suave; «ę» es una vocal nasal.",
  "audio_source": null
}
```

Decisiones a confirmar:

- **Nombres**: el anexo los pide en `snake_case`, pero todo el formato actual usa `camelCase` (`createdAt`, `minimalPairs`). Recomiendo **respetar los nombres del anexo tal cual** (el usuario los especificó, y ChatGPT los producirá igual) y documentar la excepción. Alternativa: `pronunciationApproxEs`, etc. → ver Decisión D2.
- `stressed_syllable`: **índice 1-based** de `syllable_breakdown` (entero). Si no hay sílabas, `null`.
- `audio_source`: `null` (usar voz del dispositivo) o, a futuro, `{ "kind": "file", ... }`. Por ahora solo se valida que sea `null` u objeto y se conserva.
- **Compatibilidad con `data.pronunciation` (texto libre existente)**: no se borra ni se reinterpreta automáticamente (no sé qué escribió el usuario ahí). Se sigue mostrando; la migración **no** lo convierte. Si el usuario quiere, un botón «Mover a pronunciación aproximada» lo hace con confirmación.
- **Ejemplos** (`examples[]`): admiten los mismos campos opcionales.
- Nunca se inventan datos: si falta aproximación, la pantalla dice «Sin aproximación disponible», no genera una.
- Quién aporta los datos: el usuario (formulario), ChatGPT (el prompt `docs/prompt-chatgpt.md` se amplía con estos campos, indicando «omite el campo si no estás seguro») o paquetes de contenido revisados.
- La aproximación se muestra siempre etiquetada: *«Aproximación para hispanohablantes, no es una transcripción exacta»*.

### 3.3 Entrenamiento de sonidos

15 sonidos: ą ć ę ł ń ó ś ź ż sz cz rz dz dź dż.

- Se entregan como **paquete de contenido** (JSON importable, tipo `note` con ejemplos), no como código: `docs/examples/sonidos-polacos.json`. Cada sonido: explicación comparativa con el español, 3–4 palabras reales, aproximación/IPA y notas.
- **Riesgo de contenido**: puedo redactar el paquete, pero las aproximaciones y comparaciones deben ser **revisadas por el usuario o por una fuente fiable** antes de darlas por correctas; el paquete irá marcado «borrador pendiente de revisión» hasta entonces. Se incluirán solo palabras A1 comunes y pares mínimos, todos pendientes de verificación por el usuario o una fuente fiable.
- Pantalla «Sonidos»: lista de 15 → detalle con reproductor + palabras + comparación. Ejercicio de **discriminación auditiva** (escucha la palabra y elige entre dos con pares mínimos: `ś/sz`, `ć/cz`, `ź/ż`…): respuesta con validación exacta (no se acepta la versión sin diacríticos, porque ahí está la diferencia; coherente con CLAUDE.md §6 «no ignorar diferencias que cambien el significado»).
- Las respuestas de estos ejercicios alimentan el módulo de errores con categoría `ortografia` o `comprension`.

### 3.4 Integración con ejercicios

En `views/sesion.js`: antes de responder → botón «Escuchar» (si el ejercicio lo permite, p. ej. no en el modo «español→polaco», donde escuchar la respuesta la revelaría); después de responder → reproductor con la respuesta correcta y la aproximación escrita al lado; velocidad lenta mediante el selector; **repetir por partes**: la frase se divide en trozos **por signos de puntuación y, si es larga, por grupos de palabras** (división mecánica de texto, no fonética) y cada trozo tiene su ▶. Si el elemento trae `syllable_breakdown`, ese desglose se usa para palabras sueltas.

### 3.5 Cambios para la pronunciación

| Capa | Cambio |
|---|---|
| `schema.js`/`validate.js` | Campos opcionales con tipos y límites; `null` permitido |
| `speech.js` | `rate`, `stop`, `replay`, partes |
| `ui/components.js` | `audioPlayer` |
| `views/` | detalle, formulario (campos opcionales plegados), sesión, nueva vista `sonidos` |
| Docs | `DATA_FORMAT.md`, `docs/prompt-chatgpt.md`, `ARCHITECTURE.md`, CHANGELOG |
| Pruebas | validación de campos/null, selección de voz, `rate` pasado al Utterance (con sintetizador simulado), troceado de frases, importación/exportación conservan los campos |
| `sw.js` | `PRECACHE` + `VERSION` |

---

## 4. Arquitectura actualizada

Se mantiene `UI → servicios → db.js`. Servicios nuevos (todos sin DOM, puros donde sea posible):

| Servicio | Responsabilidad |
|---|---|
| `services/inbox.js` | Bandeja: añadir lote, listar, aprobar/descartar/clasificar, resolver conflictos. Reutiliza `importer.js` (clasificación y duplicados); no lo duplica |
| `services/search.js` | Búsqueda global sobre items, errores y diario (en memoria, sin diacríticos; coherente con límite de ~5000 elementos) |
| `services/mastery.js` | Dominio por elemento a partir de `reviews` (§6.2) |
| `services/mistakes.js` (ampliado) | Frecuencia, tendencia, «superado», generar ejercicios de refuerzo |
| `services/exercises.js` (ampliado) | Nuevos tipos: transformaciones (§6.4), discriminación auditiva |
| `services/journal.js` | CRUD del diario (nunca modifica el texto original) |
| `services/goals.js` | Objetivos semanales y su progreso |
| `services/knowledge.js` | Mapa: agrega resultados por categoría |
| `services/report.js` | Informe JSON + Markdown + resumen para ChatGPT |
| `services/backups.js` | Historial de copias, recordatorio, validación |
| `services/changes.js` | Versión previa de elementos editados/reemplazados |
| `services/ai.js` (esqueleto, **etapa posterior**) | Ver §4.5 |

### 4.5 Punto de extensión para IA opcional

No se escribe código de IA ahora. Solo se fija el **contrato**: un proveedor opcional `{ name, correct(text), explain(mistake) }` registrado en `settings.aiProvider` (por defecto `null`). Toda llamada pasaría por una única función que muestra **exactamente qué texto se enviará** y pide consentimiento cada vez. Sin proveedor, los botones de IA no se muestran. Hasta implementarlo, esto es solo una regla de diseño: ningún módulo nuevo llama a la red.

---

## 5. Modelo de datos

### 5.1 IndexedDB (`DB_VERSION` 1 → 2, `upgrade` solo crea lo que falta)

| Almacén | Estado | Clave | Contenido |
|---|---|---|---|
| `items` | existe | `id` | + campos opcionales: `favorite`, pronunciación (§3.2) |
| `reviews` | existe | `itemId` | + `correctCount`, `incorrectCount` (§6.2) |
| `mistakes` | existe | `id` | + `explanation`, `detection`, `exerciseKind`, `overcomeAt` |
| `sessions` | existe | `id` | sin cambios |
| `meta` | existe | `key` | + `backups` (historial), `goals`, `declaredLevel` |
| **`inbox`** | nuevo | `id` | elementos pendientes de aprobar (§5.4) |
| **`journal`** | nuevo | `id` | entradas del diario |
| **`changes`** | nuevo | `id` | versiones previas de items |

No se tocan los datos existentes: el `upgrade` añade almacenes e índices; los registros viejos siguen siendo válidos porque todos los campos nuevos son opcionales.

### 5.2 Relaciones

```
item ──< review (1:1, itemId)
item ──< mistake (itemId)  ──> exercise item (exerciseId)
item ──< change (itemId, versión previa)
exercise item ──> targetItemIds[] ──> items
journal entry ──< mistake (journalId, opcional)
inbox entry ──> (al aprobar) item  [conserva id y source]
```

Los ids se preservan en importación, backup, restauración y aprobación desde la bandeja. Un error cuyo `itemId` ya no existe se conserva (regla existente).

### 5.3 Modo supervivencia sin módulo nuevo

Un `situation` **ya es un tipo de elemento**. Se propone ampliarlo de forma compatible en vez de crear un almacén:

- `category`: una de las 9 categorías (supermercado, transporte, estación, restaurante, farmacia, alquiler, vecinos, presentaciones, cotidiano).
- `data` (todo opcional): `context`, `phrases` (ids o `{pl,es}`), `dialogues: [{ speaker, pl, es }]`.
- Vocabulario y ejercicios relacionados: referencias por id (`relatedItemIds`).
- Los contenidos se distribuyen como **paquetes JSON importables por la Bandeja**, aprobados elemento a elemento. Así no se mezcla contenido pedagógico con el código y el usuario puede editarlo o exportarlo.
- Pantalla: lista de 9 categorías → situación → contexto, expresiones (con reproductor), diálogo, ejercicios.
- **Riesgo**: el contenido polaco lo redacto yo; debe revisarse (marcado «borrador pendiente de revisión»). No afirmo corrección lingüística.

### 5.4 Bandeja (`inbox`)

```json
{ "id": "inb-…", "addedAt": "…", "origin": "chatgpt", "batchId": "lote-…",
  "item": { "…elemento completo en formato estándar…" },
  "status": "pending",          // pending | approved | discarded
  "classification": { "state": "new|conflict|duplicate|invalid", "matchId": "vocab-kot", "issues": [] },
  "suggestedType": "word" }
```

Flujo: importar → `validate` + migración → se guarda en `inbox` (no en `items`) → el usuario revisa → **aprobar** (escribe en `items` con `db.batch`, mismas reglas de conflicto actuales) o **descartar** (queda `discarded`, no se borra hasta que el usuario vacíe). Nunca sobrescribe sin confirmación; un conflicto exige elegir acción.
Esto convierte la vista previa actual en persistente. La importación directa actual se conserva como camino rápido («Importar y revisar ahora»).

### 5.5 Errores enriquecidos

Campos nuevos opcionales en `mistakes`:

- `explanation` (texto), `exerciseKind`, `journalId`.
- `detection`: **cómo se supo que es un error** — `expected` (no coincide con la respuesta esperada documentada) · `rule` (regla simple verificable, p. ej. diacrítico ausente o letra faltante) · `user` (la persona la clasificó/corrigió) · `external` (corrección de ChatGPT/profesor importada). Es la distinción que pide la especificación; la UI la muestra como etiqueta. **No se afirma detectar errores gramaticales complejos**: la categoría gramatical sigue siendo sugerida y confirmada por el usuario (decisión existente).
- Frecuencia, tendencia y «temas débiles» **se calculan**, no se guardan (evita datos derivados inconsistentes).
- «Superado»: un error pasa a superado tras **N respuestas correctas consecutivas** del mismo elemento (propuesta N = 3), registrando `overcomeAt`. Se conserva `resolved` actual como acción manual.
- **Refuerzo automático**: botón «Practicar mis errores» genera una sesión con los elementos de errores activos usando el generador existente (no crea contenido nuevo en la biblioteca).

### 5.6 Diario (`journal`)

```json
{ "id": "diario-2026-11-28", "date": "2026-11-28", "createdAt": "…", "updatedAt": "…",
  "original": "Mam kota. Kot jest maly.",      // inmutable tras guardar
  "corrected": null,                            // la escribe el usuario (o importa de ChatGPT)
  "explanations": [ { "text": "…", "mistakeId": null } ],
  "source": "manual" }
```

`original` es inmutable (la UI lo bloquea tras guardar; editar crea nota/`corrected`, no reemplaza). Validación: 1–10 frases sugeridas (3–5 recomendado, no impuesto). Entra en backup completo y se exporta por separado.

### 5.7 Dominio por elemento (`mastery`)

Sin porcentajes arbitrarios. Se muestran **conteos reales** y un nivel **definido por reglas explícitas y visibles**:

| Nivel | Regla (sobre `reviews`) |
|---|---|
| Nuevo | sin repasos |
| Olvidado | último resultado `again`, o `lapses` ≥ 2 en los últimos 5 repasos |
| En aprendizaje | < 2 aciertos consecutivos |
| Consolidando | ≥ 2 aciertos consecutivos y intervalo < 21 días |
| Dominado | intervalo ≥ 21 días (criterio ya usado por `nextStatus`) y ≥ 3 aciertos consecutivos |

El detalle de cada elemento muestra: aciertos, fallos, último repaso, próximo repaso, historial. **Los umbrales son una propuesta a aprobar (D4).**

Problema técnico: `history` solo conserva 50 entradas → se añaden contadores `correctCount`/`incorrectCount` acumulativos (los registros viejos se completan al vuelo a partir de `history`; es una aproximación y se indica).

Prioridad de la cola (ya parcialmente implementada en `priority()`): olvidado > fallado > errores frecuentes > mucho tiempo sin repaso > nuevo.

### 5.8 Mapa de conocimientos

Por categoría (vocabulario, pronombres, verbos, conjugaciones, género, casos, construcción de frases, comprensión) se muestra: elementos por nivel de dominio, errores activos, evolución semanal de aciertos y próximos ejercicios. **Cada indicador es un conteo con su base visible** (p. ej. «12 de 40 elementos dominados») y las categorías sin datos suficientes (< 5 respuestas) muestran «sin datos suficientes», nunca un valor. Se rotula como progreso *en la app*, no como nivel de idioma. Requiere poder asignar elementos a categorías del mapa (por `type`, `category` y etiquetas); lo no clasificable queda fuera.

### 5.9 Objetivos semanales

`meta.goals`: `{ sessionsPerWeek, minutesPerSession, reinforceTopics, writingEntries }`, todos opcionales. El progreso se calcula de sesiones/diario reales de la semana actual (lunes–domingo). Sin penalizaciones ni rachas obligatorias: los objetivos se evalúan por semana y no arrastran déficit. La «racha» actual de estadísticas se mantiene solo informativa. *(Nota: los minutos requieren guardar `durationSec` en `sessions`; campo opcional nuevo.)*

### 5.10 Informe para ChatGPT

- **JSON estructurado** (`exportKind: "report"`, no restaurable) y **Markdown**, más un **resumen de contexto** corto (~1 página) para pegar al empezar una conversación.
- Contenido: nivel (el **declarado por el usuario** en ajustes, más conteos por nivel de los elementos; la app **no estima** un nivel CEFR), vocabulario incorporado, temas dominados/pendientes (según §5.7), errores frecuentes, últimas sesiones, recomendaciones (derivadas de reglas simples: p. ej. «tema con más errores activos»), no consejos generados.
- Sin identificadores personales.

---

## 6. Esquema JSON versionado: `schemaVersion` 2

**¿Por qué subir de versión si los campos nuevos son opcionales?** Porque se agregan colecciones nuevas (`journal`, `inbox` no viaja, `changes` no viaja). Una app v1 que importara un backup con diario lo ignoraría **sin avisar** y el usuario lo perdería al restaurar. Con v2, una app v1 **lo rechaza con mensaje claro** (comportamiento ya implementado). Los campos opcionales por sí solos no habrían requerido subida (DATA_FORMAT §4.4).

- **Migración 1→2** (en `migrations.js`): añade `journal: []` al sobre de backup si falta y no toca nada más. Es una migración trivial, pero explícita y probada. Las pruebas conservan un archivo v1 de ejemplo para verificar que sigue importándose.
- La app sigue **aceptando v1** y exporta siempre v2.

```json
{
  "format": "polski-lab",
  "schemaVersion": 2,
  "exportedAt": "2026-11-28T20:00:00Z",
  "exportKind": "library | backup | partial | report",
  "source": "chatgpt",
  "items":    [ /* v1 + favorite + campos de pronunciación (opcionales/null) */ ],
  "reviews":  [ /* v1 + correctCount, incorrectCount */ ],
  "mistakes": [ /* v1 + explanation, detection, exerciseKind, journalId, overcomeAt */ ],
  "sessions": [ /* v1 + durationSec */ ],
  "journal":  [ /* §5.6, solo backup o exportación de diario */ ],
  "settings": { "theme": "auto", "newItemsPerSession": 3, "speechRate": 1, "declaredLevel": "A1", "goals": {} },
  "checksum": "sha256:…"
}
```

`inbox` y `changes` **no se exportan** en la biblioteca (son estado de trabajo). El backup completo sí incluye `changes` (protege el historial) — ver D5.

---

## 7. Importación, exportación, backups

### Importación incremental (≠ restauración)

Sin cambios de principio: leer → migrar → validar → clasificar → **ir a la Bandeja** → aprobar → informe. Reglas existentes (ids determinísticos, reemplazar conserva notas/estado, conservar ambos, repasos no se pisan) se mantienen. Nuevo: al **reemplazar** se guarda la versión anterior en `changes`.

### Restauración

Operación separada y sin cambios (confirmación + backup previo automático). Ahora incluye `journal`, `changes` y los ajustes ampliados. Se verifica el `checksum` antes de tocar nada; si falla, se bloquea (salvo riesgo aceptado explícitamente, como hoy).

### Exportaciones nuevas

Diario; elementos incorporados en un rango de fechas (por `createdAt`, el usuario elige semana/rango); informe (§5.10). Las existentes siguen igual.

### Paquete para ChatGPT (documentación)

`docs/prompt-chatgpt.md` ya explica cómo pedir contenido. Se ampliará con: (a) cómo **generar** el paquete a partir de ChatGPT (formato, ejemplo, «omite lo que no sepas»), y (b) cómo **entregar** el informe (resumen de contexto) a una nueva conversación. Cualquier dato que el usuario pegue en ChatGPT sale del dispositivo por acción suya; la app no lo envía.

### Estrategia de backups (§14)

- **Manual**: ya existe. Se agrega **historial** (`meta.backups`: fecha, tipo, tamaño, número de elementos, checksum) **solo metadatos**; los archivos viven donde el usuario los guarde (Archivos de iOS, iCloud Drive, etc.).
- **Recordatorio**: tarjeta en Inicio si pasaron ≥ 7 días desde el último backup o hay cambios importantes sin respaldar (umbral configurable). Es un aviso visible al abrir la app; **no hay notificaciones en segundo plano** (iOS no lo permite de forma fiable en una PWA).
- **Validación**: botón «Verificar un backup» que comprueba formato, versión y checksum **sin restaurar**.
- **Prevención de pérdida**: backup automático *previo* a restauración (existe); `changes` para ediciones/reemplazos; borrar un elemento sigue pidiendo confirmación.
- **Persistencia del navegador**: solicitar `navigator.storage.persist()` y mostrar el resultado en Ajustes. En Safari, los datos de sitios web pueden ser purgados tras inactividad si la app no está instalada; por eso el backup en archivo es la única copia fiable.
- **No existe copia automática en la nube** y la app no lo afirmará ni lo simulará.

---

## 8. Navegación y pantallas

Se mantiene la barra inferior de 5 pestañas. Lo nuevo entra **dentro** de ellas para no recargar:

| Pestaña | Contenido actual | Se agrega |
|---|---|---|
| **Inicio** | Resumen, repasos pendientes | Tarjeta de objetivo semanal; aviso de backup; botón de búsqueda (lupa en la cabecera, global) |
| **Practicar** | Sesión, modos | Entradas: *Pronunciación* (sonidos), *Supervivencia*, *Diario*, *Transformar frases*, *Practicar mis errores* |
| **Biblioteca** | Listado, detalle, formulario | Chip «Bandeja (n)», filtros por origen/fecha/etiqueta, favoritos (★), reproductor en detalle, historial de versiones en detalle |
| **Errores** | Lista, categorías | Detalle de error (explicación, detección, evolución), «temas débiles», «superados» |
| **Progreso** | Estadísticas | *Mapa de conocimientos* (entrada a cada categoría), informe para ChatGPT |

Ajustes/Importar/Exportar siguen fuera de la barra. Nuevas rutas: `#/bandeja`, `#/buscar`, `#/diario`, `#/diario/:id`, `#/sonidos`, `#/sonidos/:id`, `#/supervivencia`, `#/supervivencia/:id`, `#/mapa`, `#/mapa/:categoria`, `#/informe`. Carga bajo demanda, como ahora.

---

## 9. Roadmap por etapas (propuesta)

(Uso «Etapa» porque «Fase 1–13» ya está en el CHANGELOG con otro significado.)

Ajusto el orden sugerido: la «FASE 1» de la especificación ya está mayormente hecha, y el anexo de pronunciación es de bajo riesgo y alto valor, por lo que va antes que consolidación.

| Etapa | Contenido | Por qué ahora |
|---|---|---|
| **E1 — Base v2 y gestión** | `schemaVersion` 2 + migración, `DB_VERSION` 2, Bandeja, búsqueda global, favoritos/etiquetas, `changes` (versión previa), historial y recordatorio de backup | Todo lo demás depende del esquema; protege datos |
| **E2 — Pronunciación** | §3 completo (reproductor, campos, sonidos, integración) | Sobre `speech.js` existente; independiente del resto |
| **E3 — Consolidación** | Dominio por elemento, errores enriquecidos, refuerzo, transformaciones del constructor, traductor inverso | Reutiliza SRS y generador actuales |
| **E4 — Producción** | Diario, modo supervivencia (con paquetes de contenido) | Necesita Bandeja y reproductor |
| **E5 — Seguimiento** | Mapa de conocimientos, objetivos, informe ChatGPT | Necesitan datos de E3/E4 |
| **E6 — Ampliaciones** | IA opcional, audio grabado, comprensión auditiva avanzada | Fuera del MVP |

Cada etapa termina con: pruebas, documentación actualizada, `VERSION` del Service Worker, CHANGELOG, y **tu aprobación antes de empezar la siguiente**.

---

## 10. Riesgos técnicos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Calidad/comportamiento de `rate` 0,5 en iOS | Medio (pedagógico) | Probar en iPhone; documentar; audio grabado como plan B |
| Sin voz polaca instalada en el dispositivo | Alto para pronunciación | Detección real + instrucciones (ya existe); la app sigue funcionando sin audio |
| Safari purga IndexedDB en sitios no instalados/inactivos | **Alto** (pérdida de datos) | `storage.persist()`, instalar como PWA, recordatorio de backup, backups en archivo |
| Migración 1→2 en usuarios con datos reales | Alto | Backup automático previo a abrir la base v2, pruebas con archivo v1 real, `upgrade` solo aditivo |
| Contenido pedagógico (sonidos, supervivencia, aproximaciones) con errores | Alto (aprendizaje incorrecto) | Marcar «borrador pendiente de revisión»; revisión del usuario; no presentar como verificado |
| Crecimiento de `reviews`/`mistakes`/`journal` y búsqueda en memoria | Bajo-medio | Límite actual ~5000 elementos; medir antes de optimizar |
| Backups con diario pueden contener datos personales | Medio | Aviso al exportar; el informe para ChatGPT excluye el diario por defecto |
| Alcance excesivo / app recargada | Medio | Etapas con aprobación; todo dentro de las 5 pestañas |
| Dominio/umbrales arbitrarios | Medio | Reglas explícitas y visibles (D4); nunca porcentajes inventados |

---

## 11. Complejidad relativa

Escala: 1 (trivial) – 5 (alta). «Riesgo datos» = posibilidad de pérdida/corrupción.

| Funcionalidad | Valor pedagógico | Complejidad | Mantenimiento | Riesgo datos |
|---|---|---|---|---|
| Esquema v2 + migración | – | 2 | 1 | **4** |
| Bandeja | 3 | 3 | 2 | 2 |
| Búsqueda global | 4 | 2 | 1 | 1 |
| Favoritos / etiquetas | 2 | 1 | 1 | 1 |
| Historial de versiones previas | 2 | 2 | 2 | 1 |
| Historial/recordatorio de backup | 3 | 2 | 1 | 1 |
| Reproductor + velocidades | 5 | 2 | 2 | 1 |
| Campos de pronunciación | 4 | 2 | 1 | 1 |
| Sonidos + discriminación | 5 | 3 | 2 | 1 |
| Dominio por elemento | 4 | 2 | 2 | 1 |
| Errores enriquecidos + refuerzo | 5 | 3 | 2 | 1 |
| Transformaciones / traductor inverso | 4 | 4 | 3 | 1 |
| Diario | 4 | 2 | 1 | 2 |
| Modo supervivencia | 4 | 2 (código) + contenido | 2 | 1 |
| Mapa de conocimientos | 3 | 3 | 2 | 1 |
| Objetivos semanales | 2 | 2 | 1 | 1 |
| Informe ChatGPT | 3 | 2 | 1 | 1 |
| IA opcional | 3 | 5 | 4 | 3 |

La complejidad real de «Transformaciones» es la mayor entre las incluidas: cambiar género/número/pronombre en polaco exige **respuestas esperadas documentadas por el contenido** (no reglas morfológicas generales). Propuesta: solo ejercicios con respuestas aportadas (como los `exercise` actuales) y plantillas sobre **verbos con conjugación ya cargada**, que sí se pueden transformar con certeza (cambio de pronombre = otra forma de la tabla).

---

## 12. Decisiones que necesito de ti

- **D1.** ¿Apruebas el orden de etapas E1→E6 (pronunciación antes que consolidación)?
- **D2.** Nombres de campos de pronunciación: ¿`snake_case` tal cual el anexo (recomendado) o `camelCase` coherente con el resto?
- **D3.** ¿Subimos a `schemaVersion` 2 (recomendado, §6)?
- **D4.** Umbrales de dominio (§5.7) y «superado = 3 aciertos consecutivos». ¿Los aceptas o prefieres otros?
- **D5.** ¿El backup completo incluye `changes` (versiones previas)? Recomendado sí; aumenta algo el tamaño.
- **D6.** Contenido de sonidos y supervivencia: ¿lo redacto yo como borrador a revisar, o prefieres traerlo de ChatGPT/PolyChat y que yo solo construya el módulo? (Recomiendo lo segundo para sonidos —la fonética es donde más fácil me equivoco— y lo primero para supervivencia A1.)
- **D7.** ¿Probarás `rate` 0,5 / 0,75 en tu iPhone al terminar E2 antes de dar por cerrada la etapa?
