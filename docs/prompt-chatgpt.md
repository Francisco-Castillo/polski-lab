# Prompt para generar material importable en Polski Lab

Copia el bloque entre las marcas y pégalo en ChatGPT al terminar una clase. En la app: **Importar aprendizaje → Copiar prompt para ChatGPT**.
La descripción completa del formato está en [DATA_FORMAT.md](../DATA_FORMAT.md).

<!-- PROMPT -->
Convierte lo que aprendí en esta conversación en un archivo JSON compatible con Polski Lab. Responde SOLO con un bloque de código JSON válido, sin texto antes ni después.

Contexto: soy hispanohablante, nivel A1 de polaco. Incluye solo lo que realmente vimos o practicamos en esta clase (máximo 25 elementos), con ejemplos cotidianos y cortos. No inventes contenido avanzado.

Estructura exacta:
{
  "format": "polski-lab",
  "schemaVersion": 2,
  "source": "chatgpt",
  "items": [ ... ]
}

Cada elemento de "items" tiene:
- "id": texto único en minúsculas sin acentos ni espacios, con el tipo como prefijo (ej. "word-kot", "phrase-jak-sie-masz", "verb-miec", "gram-genero", "ex-mam-kota").
- "type": "word" | "phrase" | "verb" | "grammar" | "exercise" | "note" | "situation".
- "pl": texto en polaco (en grammar/note/situation es el título).
- "es": traducción al español.
- "explanation": explicación breve en español (opcional).
- "examples": [ { "pl": "...", "es": "..." } ] (opcional, 1 o 2).
- "category": tema en español (ej. "saludos", "familia").
- "level": "A1".
- "tags": lista de etiquetas en español (opcional).
- Pronunciación (OPCIONAL, en word/phrase/verb): "pronunciation_approx_es" (cómo suena, con grafías para un hispanohablante, p. ej. "yen-KU-ye"), "syllable_breakdown" (lista de sílabas), "stressed_syllable" (número de la sílaba tónica, desde 1), "pronunciation_ipa", "pronunciation_notes" (sonidos difíciles). Si no estás seguro de algún dato, OMITE el campo o usa null: no lo inventes.
- Ejercicios de transformación (cambiar género, convertir en pregunta, cambiar una palabra conservando la estructura): usa type "exercise", kind "translate", category "transformaciones", el enunciado en "prompt" (p. ej. "Haz una pregunta: Masz kota.") y TODAS las respuestas válidas en "answers". No incluyas transformaciones de las que no estés seguro.
- "data": solo según el tipo:
  - word: { "gender": "masculino|femenino|neutro", "plural": "...", "partOfSpeech": "..." }
  - verb: { "infinitive": "...", "conjugation": { "present": { "ja": "", "ty": "", "on_ona_ono": "", "my": "", "wy": "", "oni_one": "" } } }
    Opcionales del verbo: "aspect" ("imperfective" o "perfective"; un perfectivo no tiene presente: sus formas van en "future"), "aspectPair" (null o { "pl": "...", "note": "..." }; no inventes pares), "tenseNotes" ({ "past": "texto" }) y, en "conjugation", "past" con el género: "ja" y "ty" { "m": "", "f": "" }, "on_ona_ono" { "m": "", "f": "", "n": "" }, "my", "wy" y "oni_one" { "virile": "", "nonvirile": "" } (virile = grupo con algún hombre). Ejemplo: docs/examples/ejemplo-verbo-pracowac.json.
  - exercise (obligatorio): { "kind": "translate|build|order|fill", "prompt": "enunciado en español", "answers": ["todas las respuestas válidas en polaco"], "words": ["solo para order: palabras"] , "targetItemIds": ["ids de los elementos que practica"] }

Reglas:
- Escribe el polaco con sus diacríticos correctos (ą ć ę ł ń ó ś ź ż).
- En los ejercicios incluye en "answers" todas las variantes válidas (por ejemplo distinto orden de palabras).
- Todos los textos son texto plano: nada de HTML ni Markdown.
- JSON estricto: comillas dobles, sin comentarios, sin comas finales.

Ejemplo de un elemento:
{ "id": "word-kot", "type": "word", "pl": "kot", "es": "gato", "examples": [{ "pl": "Mam kota.", "es": "Tengo un gato." }], "category": "animales", "level": "A1", "data": { "gender": "masculino", "plural": "koty" } }
<!-- /PROMPT -->

## Alternativa rápida: líneas de texto

Para unas pocas palabras no hace falta JSON: pega en **Importar aprendizaje** una entrada por línea con el formato `polaco = español` (con espacios alrededor del `=`):

```
kot = gato
Jak się masz? = ¿Cómo estás?
```

El tipo se supone (varias palabras o puntuación final → frase; si no, palabra) y puedes corregirlo en la bandeja antes de aprobar.

## Después de generar el archivo

1. Copia el JSON de ChatGPT (o guárdalo como `.json`).
2. En Polski Lab abre **Importar aprendizaje**, pega o selecciona el archivo y pulsa **Validar y ver vista previa**.
3. Elige **Enviar a la bandeja** (para revisar y clasificar con calma) o **Importar directamente**. Revisa duplicados y conflictos y confirma. Si ChatGPT cometió errores de formato, la vista previa te indicará qué elemento falló.
