# Formato de intercambio de Polski Lab (versión 2)

Archivo JSON UTF-8. Es el formato principal de importación y exportación. El conocimiento pertenece al usuario: este formato es público, documentado y no depende de la app.

Ejemplo completo y válido (se usa en las pruebas): [docs/examples/ejemplo-completo.json](docs/examples/ejemplo-completo.json).

## 1. Sobre

```json
{
  "format": "polski-lab",
  "schemaVersion": 2,
  "exportedAt": "2026-11-28T20:00:00Z",
  "exportKind": "library",
  "source": "chatgpt",
  "items": []
}
```

| Campo | Obligatorio | Descripción |
|---|---|---|
| `format` | sí | Siempre `"polski-lab"`. |
| `schemaVersion` | sí | Entero. Versión del formato (actual: **2**; la 1 sigue aceptándose, ver §7). |
| `items` | sí | Lista de elementos de la biblioteca. |
| `exportedAt` | no | Fecha ISO 8601. |
| `exportKind` | no | `library`, `backup` o `partial`. |
| `source` | no | Origen por defecto de los elementos que no lo indican. |
| `reviews`, `mistakes`, `sessions` | no | Progreso y errores (ver §3). Solo en backups. |
| `journal`, `changes` | no | Diario y versiones anteriores de elementos (ver §3). Solo en backups (el diario también en su exportación propia). |
| `settings` | no | Configuración necesaria para restaurar: `theme`, `newItemsPerSession`, `speechRate`, `declaredLevel` (A1–C2, lo declara la persona) y `goals` (objetivos semanales). Al importar se validan y lo desconocido se ignora. |
| `checksum` | no | `"sha256:<64 hex>"`: SHA-256 del sobre serializado con `JSON.stringify` y sin este campo. Detecta archivos dañados; no es una firma de seguridad. Lo generan todas las exportaciones de la app. |

**Para ChatGPT bastan `format`, `schemaVersion` e `items`.**

## 2. Elementos (`items`)

Todos comparten los campos base; el bloque `data` varía según `type`.

| Campo | Obligatorio | Descripción |
|---|---|---|
| `id` | no* | Texto único: letras, números, `_ . : -` (máx. 100). Se recomienda un slug legible (`vocab-kot`). *Si falta, la app genera uno determinístico. |
| `type` | sí | `word`, `phrase`, `verb`, `grammar`, `exercise`, `note`, `situation`. |
| `pl` | sí | Texto en polaco (en `grammar`, `note` y `situation` actúa como título). |
| `es` | recomendado | Traducción. Falta → advertencia en `word`, `phrase` y `verb`. |
| `explanation` | no | Explicación breve. |
| `examples` | no | Lista de `{ "pl": "...", "es": "..." }`. |
| `category` | no | Texto libre (`saludos`, `animales`…). |
| `level` | no | `A1`, `A2`, `B1`, `B2`, `C1`, `C2`. |
| `tags` | no | Lista de textos. |
| `favorite` | no | `true`/`false`. Marca personal (v2). |
| `source` | no | `chatgpt`, `polychat`, `manual`, `polskilab`, `imported`. |
| `status` | no | `pending`, `learning`, `learned`. |
| `createdAt`, `updatedAt` | no | Fechas ISO 8601. |
| `notes` | no | Notas personales. |
| `data` | según tipo | Ver abajo. |

### `data` por tipo

- **word**: `partOfSpeech`, `gender`, `plural`, `pronunciation` (opcionales, texto) y `minimalPairs` (opcional, lista de palabras que se confunden con esta, por ejemplo `["laska"]` para `łaska`; la app no acepta automáticamente la versión sin diacríticos cuando es ambigua).
- **verb**: `infinitive`, `aspect`, `aspectPair`, `conjugation` y `tenseNotes` (todos opcionales). Ejemplo completo: [docs/examples/ejemplo-verbo-pracowac.json](docs/examples/ejemplo-verbo-pracowac.json).
  - `infinitive`: igual que `pl` (advertencia si difiere).
  - `aspect`: `imperfective` o `perfective` (otro valor: advertencia). Un verbo perfectivo **no tiene presente**: sus formas con sentido de futuro van en `future`.
  - `aspectPair`: `null` u objeto `{ pl, itemId?, note? }` con el verbo del otro aspecto (`pl` obligatorio; `itemId` apunta al elemento si está en la biblioteca; `note` aclara, por ejemplo, que `popracować` es un derivado y no un par). Si el verbo no tiene par real, `null` y se explica en `tenseNotes` o `explanation`: no se inventa.
  - `conjugation`: `{ "<tiempo>": { "<persona>": forma } }`. Tiempos esperados: `present`, `past`, `future`, `imperative` (otro: advertencia, se conserva). Personas: `ja`, `ty`, `on_ona_ono`, `my`, `wy`, `oni_one`. La forma es un texto o, **solo en `past`**, un objeto por género/número:
    - `ja`, `ty`: `{ "m", "f" }`; `on_ona_ono`: `{ "m", "f", "n" }` (singular).
    - `my`, `wy`, `oni_one`: `{ "virile", "nonvirile" }` (plural; *virile* = grupo con al menos un hombre, *nonvirile* = grupo sin hombres; en `oni_one` son *oni* y *one*).
    - Una clave que no corresponde a la persona, un objeto vacío o una forma vacía son **error**; que falten variantes es advertencia. Un texto sigue siendo válido (compatibilidad con archivos anteriores; `"pracowałem / pracowałam"` también funciona en los ejercicios).
  - `tenseNotes`: `{ "<tiempo>": "texto" }` con excepciones y diferencias con el español (por ejemplo, el pasado polaco no distingue pretérito de imperfecto).
  - La irregularidad y el grupo (`irregular`, `-ować`) se anotan con `tags`. Los datos de seguimiento **no** forman parte del catálogo: viven en `reviews` y `mistakes`.
- **exercise** (`data` obligatorio):
  - `kind`: `translate`, `build`, `order` o `fill`.
  - `prompt`: enunciado.
  - `answers`: lista con **una o más** respuestas válidas.
  - `words`: palabras desordenadas (obligatorio, mínimo 2, en `order`).
  - `targetItemIds`: ids de los elementos que practica (opcional).
- **situation** (modo supervivencia; todo opcional, así que una situación sin `data` sigue siendo válida): `title_es` (título en español), `context`, `phrases` (expresiones frecuentes: `[{ pl, es }]`, admiten los campos de pronunciación), `dialogues` (`[{ title, lines: [{ speaker, pl, es }] }]`), `relatedItemIds` (ids del vocabulario relacionado) y `exerciseItemIds` (ids de ejercicios). Los ejemplos van en `examples`, el nivel en `level` y la categoría en `category`, que debe coincidir (sin distinguir mayúsculas ni acentos) con una de: Supermercado · Transporte público · Estación de tren · Restaurante · Farmacia · Alquiler de vivienda · Conversaciones con vecinos · Presentaciones personales · Conversaciones cotidianas (otras categorías aparecen en «Otras situaciones»). Conviene **no** rellenar `es` en una situación: así no entra en el repaso como si fuera vocabulario (el título en español va en `data.title_es`).
- **phrase, grammar, note**: sin `data` obligatorio; usan los campos base.

### Pronunciación (campos opcionales, v2)

En `word`, `phrase`, `verb` y en cada elemento de `examples`. **Todos son opcionales y admiten `null`**; no se asume que haya audio ni aproximación. Son un cambio compatible (campos opcionales nuevos): no subieron `schemaVersion` por sí solos.

| Campo | Tipo | Descripción |
|---|---|---|
| `pronunciation_available` | booleano / null | ¿El contenido trae datos de pronunciación? (No indica si el dispositivo tiene voz: eso se comprueba al reproducir.) |
| `pronunciation_language` | texto / null | Idioma de referencia de la aproximación (`"es"`). |
| `pronunciation_approx_es` | texto / null | Aproximación con grafías para hispanohablantes (`"yen-KU-ye"`). **Ayuda pedagógica, no transcripción exacta.** |
| `pronunciation_ipa` | texto / null | IPA opcional (`"/d͡ʑɛŋˈku.jɛ/"`). |
| `syllable_breakdown` | lista de textos / null | División silábica (`["dzię","ku","ję"]`). |
| `stressed_syllable` | entero ≥ 1 / null | Posición (desde 1) de la sílaba tónica en `syllable_breakdown`. Error si supera su longitud. |
| `pronunciation_notes` | texto / null | Sonidos difíciles. |
| `audio_source` | objeto / null | Reservado para audio propio (`null` = voz del dispositivo). Hoy solo se valida y se conserva. |

La app **no genera** ninguno de estos datos: los aporta la persona (formulario del elemento), ChatGPT o un paquete importado. Si faltan, no se muestra nada ni se inventa. El campo antiguo `data.pronunciation` (texto libre) sigue admitido; no se convierte solo: el detalle ofrece «Mover a pronunciación aproximada» con confirmación.

Ejemplo: [docs/examples/ejemplo-pronunciacion.json](docs/examples/ejemplo-pronunciacion.json).

### Paquete de sonidos (convención)

El entrenamiento de sonidos (ą ć ę ł ń ó ś ź ż sz cz rz dz dź dż) usa apuntes normales: `type: "note"`, `category: "sonidos"` y `pl` igual al sonido (`"ś"`). La explicación comparativa va en `explanation`, y las palabras reales en `examples` (cada una puede llevar sus campos de pronunciación). Para la práctica de escucha («Escuchar y elegir») se usan los pares de `data.minimalPairs` del vocabulario. Un sonido sin apunte se muestra como «sin contenido».

### Paquetes de contenido y borradores

El contenido pedagógico (situaciones, sonidos…) se distribuye como paquetes JSON normales que se importan por la bandeja. Lo redactado **sin revisión por una fuente fiable** lleva la etiqueta `borrador-sin-revisar` en `tags`; la app lo avisa en pantalla y la persona la quita cuando lo contrasta (en una situación, con «Ya lo revisé»). El paquete de ejemplo [docs/packs/supervivencia-a1.json](docs/packs/supervivencia-a1.json) (9 situaciones A1, una por categoría, con su vocabulario y ejercicios) es un borrador de este tipo: **no está verificado** y puede contener errores. No incluye aproximaciones de pronunciación a propósito.

### Ejercicios de transformación (convención)

Cambiar género, transformar afirmaciones en preguntas, cambiar una palabra conservando la estructura o adaptar una frase no se pueden generar con seguridad por reglas. Se documentan como ejercicios normales (`type: "exercise"`, `kind: "translate"` o `"fill"`, con **todas** las respuestas válidas en `answers`) y `category: "transformaciones"`; entran en la práctica «Transformar frases». El cambio de pronombre, de tiempo y de número (singular/plural) sí se genera solo, a partir de las tablas de `conjugation` y del campo `plural` del vocabulario.

### Ejemplos mínimos (los que debería producir ChatGPT)

Palabra:
```json
{ "id": "vocab-kot", "type": "word", "pl": "kot", "es": "gato", "level": "A1", "source": "chatgpt",
  "data": { "gender": "masculino", "plural": "koty" } }
```
Frase:
```json
{ "id": "phrase-jak-sie-masz", "type": "phrase", "pl": "Jak się masz?", "es": "¿Cómo estás?", "level": "A1" }
```
Verbo conjugado:
```json
{ "id": "verb-miec", "type": "verb", "pl": "mieć", "es": "tener", "level": "A1",
  "data": { "infinitive": "mieć", "conjugation": { "present": {
    "ja": "mam", "ty": "masz", "on_ona_ono": "ma", "my": "mamy", "wy": "macie", "oni_one": "mają" } } } }
```
Gramática:
```json
{ "id": "gram-genero-sustantivos", "type": "grammar", "pl": "Género de los sustantivos",
  "explanation": "Masculinos: consonante (kot). Femeninos: -a (kawa). Neutros: -o/-e (mleko).",
  "examples": [{ "pl": "kawa", "es": "café (femenino)" }] }
```
Ejercicio:
```json
{ "id": "ex-mam-kota", "type": "exercise", "pl": "Construir: Tengo un gato", "level": "A1",
  "data": { "kind": "build", "prompt": "Tengo un gato.", "answers": ["Mam kota.", "Kota mam."], "words": ["kota", "Mam"] } }
```

## 3. Colecciones de progreso (solo backups)

- **reviews** (una por elemento): `itemId` (obligatorio), `ease`, `intervalDays`, `dueAt`, `repetitions`, `lapses`, `lastReviewedAt`, `history: [{ at, result }]` con `result` ∈ `again`, `hard`, `good`, `easy`. Opcionales: `correctCount` e `incorrectCount` (enteros ≥ 0, aciertos y fallos acumulados; `history` solo guarda los últimos 50). Si faltan, la app los calcula desde `history`. El **nivel de dominio** (nuevo, olvidado, en aprendizaje, consolidando, dominado) **no se guarda**: se calcula siempre con reglas explícitas ([js/services/mastery.js](js/services/mastery.js)).
- **mistakes**: `id`, `category`, `userAnswer`, `expected`, `at` (obligatorios); `itemId`, `exerciseId`, `resolved` (opcionales). `category` ∈ `vocabulario`, `conjugacion`, `genero`, `numero`, `casos`, `orden`, `ortografia`, `comprension`. Opcionales: `explanation` (texto), `exerciseKind` (tipo del ejercicio donde ocurrió), `tense` y `person` (en conjugación: tiempo, p. ej. `past`, y persona, p. ej. `ja`, en que se falló; una persona fuera de `ja, ty, on_ona_ono, my, wy, oni_one` da advertencia), `journalId` (entrada de diario relacionada), `overcomeAt` (fecha ISO en que se dio por superado: 3 aciertos seguidos del mismo elemento posteriores al error) y `detection`: cómo se supo que era un error — `expected` (no coincide con la respuesta esperada documentada), `rule` (regla simple verificable: diacrítico, errata de una letra, mismo contenido en otro orden), `user` (la persona cambió la categoría sugerida) o `external` (corrección de ChatGPT o un profesor). La app **no verifica gramática compleja**; frecuencia, tendencia y temas débiles se calculan, no se guardan.
- **sessions**: `id`, `startedAt` (obligatorios) y el estado de la sesión: `mode` (`study`, `review`, `errors`, `sentences`, `transform`, `conjugation`, `situation`, `listen` y, desde la evolución interactiva, `quick`, `daily` y `dialogue` —con `situationId`, `dialogueIndex` y `role`, y ejercicios con un objeto `dialogue` { situationId, title, role, context }—; esta última lleva `dayKey` «AAAA-MM-DD» en hora local), `queue` (pasos con sus ejercicios), `index`, `results` (`{ index, result, itemId, at }` y, en los reintentos, `retry: true`), `updatedAt`, `finishedAt`. Los ejercicios de `queue[].exercise` tienen un `kind` (`translate`, `build`, `order`, `fill`, `learn` y, desde la evolución interactiva, `choice` —con `options`—, `match` —con `pairs` e `itemIds`—, `cloze` y `dictation`); son datos generados al empezar la sesión (un fallo añade a `queue` un paso `{ step: "retry", retry: true, exercise }` unos pasos después; es solo práctica: no cambia repasos ni crea errores), no contenido de la biblioteca, y un `kind` desconocido se conserva sin error. Las respuestas de las sesiones son la fuente del mapa de conocimientos y de los objetivos. Una ronda de «Escuchar y elegir» se guarda como sesión `listen` ya terminada (no cambia los repasos). Al importar en modo fusión solo se incorporan las sesiones terminadas.

- **journal** *(v2)*: entradas del diario personal. `id` (`diario-AAAA-MM-DD`, con `-2`, `-3`… si hay varias el mismo día), `date` (AAAA-MM-DD) y `original` (obligatorios: el texto tal como lo escribió la persona; **inmutable**, ni la app ni una importación lo reemplazan); opcionales: `corrected` (versión corregida que escribe o pega la persona, o que resulta de aceptar sugerencias del corrector; la app nunca la aplica sin que la persona acepte), `explanations` (lista de `{ text, mistakeId }`, `mistakeId` apunta al error marcado), `source`, `createdAt`, `updatedAt` y campos futuros. Escritura guiada y entrenador (opcionales; las entradas anteriores no los tienen y siguen siendo válidas): `topic` (id del tema elegido, texto), `level` (nivel de escritura: `1` básico, `2` intermedio o `3` expresivo; orienta, no bloquea), `answers` (lista de `{ q, a, qEs? }`: pregunta en polaco, respuesta de la persona y traducción de la pregunta), `corrections` (historial del corrector, una por cada «Guardar corrección»: `{ text, explanations?, improved?, translation?, newWords?, at? }`: `text` es el texto corregido, `explanations` y `newWords` son listas de textos, `improved` la versión ligeramente mejorada y `translation` su traducción; las correcciones se añaden, nunca reemplazan el original) y `newWords` (ids de elementos guardados en el vocabulario desde la entrada). Límites: 100 respuestas, 50 correcciones, 200 palabras nuevas. Los errores marcados en una entrada son `mistakes` con `journalId` y `detection: "user"`. Se exporta por separado (JSON complemento y Markdown) y viaja en el backup. Al importar, una entrada con un id que ya existe **nunca** se sobrescribe.
- **changes** *(v2)*: versiones anteriores de elementos. `id`, `itemId`, `at`, `reason` (`edit`, `replace`, `delete` o `restore`) y `previous` (el elemento completo tal como estaba, validado como un elemento). Máximo 20 por elemento. Permiten recuperar ediciones, reemplazos y elementos eliminados.

Un error de un ejercicio **no** es un elemento de biblioteca: va en `mistakes`.

> La **bandeja de entrada** (`inbox`) es estado de trabajo de la app: no forma parte del formato de intercambio ni de los backups.

## 4. Reglas de compatibilidad

1. `schemaVersion` es un entero. Cada cambio incompatible sube la versión y añade una función en [js/data/migrations.js](js/data/migrations.js).
2. La app **acepta versiones anteriores** (las migra al importar) y **rechaza versiones más nuevas** con un mensaje claro.
3. Los **campos desconocidos no son error y se conservan** al importar y reexportar.
4. Los cambios compatibles (campos opcionales nuevos) no suben la versión, pero se documentan aquí y en [CHANGELOG.md](CHANGELOG.md).
5. Cualquier cambio de este formato exige actualizar este documento, las migraciones y las pruebas.

## 5. Límites (seguridad)

Archivo ≤ 5 MB · ≤ 5000 elementos · textos ≤ 5000 caracteres · ≤ 30 etiquetas y ≤ 50 ejemplos por elemento. El contenido importado se trata siempre como **texto**, nunca como HTML ni código.

## 6. Validación

Implementada en [js/data/validate.js](js/data/validate.js). Cada error indica su ruta (`items[3].data.answers`) y un mensaje en español. Hay **errores** (impiden importar ese contenido) y **advertencias** (no lo impiden, por ejemplo falta de traducción).

## 7. Historial de versiones del formato

| Versión | Cambios | Migración |
|---|---|---|
| 1 | Versión inicial. | — |
| 2 | Campo opcional `favorite` en elementos; colecciones `journal` y `changes` en backups. Después, sin cambio de versión (campos opcionales): campos de pronunciación; pasado de los verbos con género y número, `aspectPair` y `tenseNotes`; `tense` y `person` en `mistakes`; contadores en `reviews`; `explanation`, `detection`, `exerciseKind`, `journalId` y `overcomeAt` en `mistakes`; `explanations` y `source` validados en `journal`; bloque `data` de las situaciones. | `1→2` ([js/data/migrations.js](js/data/migrations.js)): a los backups v1 les añade `journal: []` y `changes: []`; el resto no cambia. Sin cambio de versión (campos opcionales del diario): `topic`, `level`, `answers`, `corrections` y `newWords` en `journal`. |

**Verbos con pasado por género sin subir la versión.** Una app anterior que reciba un verbo con el pasado como objeto lo rechaza con un error por elemento (no lo corrompe ni lo descarta en silencio), y el resto del archivo se importa. Por eso no se subió `schemaVersion`.

**¿Por qué subir la versión si los campos nuevos son opcionales?** Porque se añadieron colecciones: una app v1 que importara un backup con diario lo ignoraría sin avisar y la persona lo perdería al restaurar. Con la v2, esa app lo rechaza con un mensaje claro. Un archivo v1 se sigue importando y restaurando (se migra al leerlo); la app siempre exporta v2. Hay un backup v1 de ejemplo para las pruebas en [docs/examples/ejemplo-v1.json](docs/examples/ejemplo-v1.json).

## 8. Objetivos semanales (`settings.goals`)

Todo opcional: `sessionsPerWeek` (1–14), `minutesPerSession` (5–60), `writingEntries` (1–14) y `reinforceTopics` (hasta 3 claves del mapa: `vocabulario`, `pronombres`, `verbos`, `conjugaciones`, `genero`, `casos`, `construccion`, `comprension`). Lo no válido se descarta al importar. No hay penalizaciones ni arrastre: cada semana (lunes a domingo, hora local) empieza de cero.

## 9. Informe de aprendizaje (`polski-lab-report`)

Archivo **solo de lectura**, distinto del formato de intercambio: tiene `"format": "polski-lab-report"` y `reportVersion`, y la app **no lo importa** (lo rechaza con un mensaje claro). Lo genera [js/services/report.js](js/services/report.js) con datos reales: `student` (lengua, `declaredLevel` declarado por la persona y una nota de que la app no estima niveles), `library` (conteos por tipo, nivel y estado), `vocabulary` (dominado, consolidando, en aprendizaje u olvidado, con límite de 40 por lista e indicando cuántos faltan), `practice` (por categoría del mapa: respuestas correctas de total, elementos dominados de total, errores; solo hay valoración con 5 o más respuestas; `comparison` solo si hay al menos dos categorías medidas), `mistakes` (sin resolver, por categoría y los más frecuentes con lo que se escribió y lo correcto), `recentSessions`, `dueNow`, `diary` (solo el recuento; **el texto del diario no se incluye**) y `recommendations` (reglas simples sobre esos datos). También existe en Markdown y como resumen de contexto para pegar en ChatGPT. Cambiar este formato exige subir `reportVersion` y documentarlo aquí.
