# Formato de intercambio de Polski Lab (versión 1)

Archivo JSON UTF-8. Es el formato principal de importación y exportación. El conocimiento pertenece al usuario: este formato es público, documentado y no depende de la app.

Ejemplo completo y válido (se usa en las pruebas): [docs/examples/ejemplo-completo.json](docs/examples/ejemplo-completo.json).

## 1. Sobre

```json
{
  "format": "polski-lab",
  "schemaVersion": 1,
  "exportedAt": "2026-11-28T20:00:00Z",
  "exportKind": "library",
  "source": "chatgpt",
  "items": []
}
```

| Campo | Obligatorio | Descripción |
|---|---|---|
| `format` | sí | Siempre `"polski-lab"`. |
| `schemaVersion` | sí | Entero. Versión del formato (actual: **1**). |
| `items` | sí | Lista de elementos de la biblioteca. |
| `exportedAt` | no | Fecha ISO 8601. |
| `exportKind` | no | `library`, `backup` o `partial`. |
| `source` | no | Origen por defecto de los elementos que no lo indican. |
| `reviews`, `mistakes`, `sessions` | no | Progreso y errores (ver §3). Solo en backups. |
| `settings` | no | Configuración necesaria para restaurar. |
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
| `source` | no | `chatgpt`, `polychat`, `manual`, `polskilab`, `imported`. |
| `status` | no | `pending`, `learning`, `learned`. |
| `createdAt`, `updatedAt` | no | Fechas ISO 8601. |
| `notes` | no | Notas personales. |
| `data` | según tipo | Ver abajo. |

### `data` por tipo

- **word**: `partOfSpeech`, `gender`, `plural`, `pronunciation` (opcionales, texto) y `minimalPairs` (opcional, lista de palabras que se confunden con esta, por ejemplo `["laska"]` para `łaska`; la app no acepta automáticamente la versión sin diacríticos cuando es ambigua).
- **verb**: `infinitive`, `aspect`, `conjugation`: `{ "<tiempo>": { "<persona>": "forma" } }`. Personas: `ja`, `ty`, `on_ona_ono`, `my`, `wy`, `oni_one`.
- **exercise** (`data` obligatorio):
  - `kind`: `translate`, `build`, `order` o `fill`.
  - `prompt`: enunciado.
  - `answers`: lista con **una o más** respuestas válidas.
  - `words`: palabras desordenadas (obligatorio, mínimo 2, en `order`).
  - `targetItemIds`: ids de los elementos que practica (opcional).
- **phrase, grammar, note, situation**: sin `data` obligatorio; usan los campos base.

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

- **reviews** (una por elemento): `itemId` (obligatorio), `ease`, `intervalDays`, `dueAt`, `repetitions`, `lapses`, `lastReviewedAt`, `history: [{ at, result }]` con `result` ∈ `again`, `hard`, `good`, `easy`.
- **mistakes**: `id`, `category`, `userAnswer`, `expected`, `at` (obligatorios); `itemId`, `exerciseId`, `resolved` (opcionales). `category` ∈ `vocabulario`, `conjugacion`, `genero`, `numero`, `casos`, `orden`, `ortografia`, `comprension`.
- **sessions**: `id`, `startedAt` (obligatorios) y el estado de la sesión: `mode`, `queue` (pasos con sus ejercicios), `index`, `results`, `updatedAt`, `finishedAt`. Al importar en modo fusión solo se incorporan las sesiones terminadas.

Un error de un ejercicio **no** es un elemento de biblioteca: va en `mistakes`.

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
