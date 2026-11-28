# Prompt para generar material importable en Polski Lab

Copia el bloque entre las marcas y pégalo en ChatGPT al terminar una clase. En la app: **Importar aprendizaje → Copiar prompt para ChatGPT**.
La descripción completa del formato está en [DATA_FORMAT.md](../DATA_FORMAT.md).

<!-- PROMPT -->
Convierte lo que aprendí en esta conversación en un archivo JSON compatible con Polski Lab. Responde SOLO con un bloque de código JSON válido, sin texto antes ni después.

Contexto: soy hispanohablante, nivel A1 de polaco. Incluye solo lo que realmente vimos o practicamos en esta clase (máximo 25 elementos), con ejemplos cotidianos y cortos. No inventes contenido avanzado.

Estructura exacta:
{
  "format": "polski-lab",
  "schemaVersion": 1,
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
- "data": solo según el tipo:
  - word: { "gender": "masculino|femenino|neutro", "plural": "...", "partOfSpeech": "..." }
  - verb: { "infinitive": "...", "conjugation": { "present": { "ja": "", "ty": "", "on_ona_ono": "", "my": "", "wy": "", "oni_one": "" } } }
  - exercise (obligatorio): { "kind": "translate|build|order|fill", "prompt": "enunciado en español", "answers": ["todas las respuestas válidas en polaco"], "words": ["solo para order: palabras"] , "targetItemIds": ["ids de los elementos que practica"] }

Reglas:
- Escribe el polaco con sus diacríticos correctos (ą ć ę ł ń ó ś ź ż).
- En los ejercicios incluye en "answers" todas las variantes válidas (por ejemplo distinto orden de palabras).
- Todos los textos son texto plano: nada de HTML ni Markdown.
- JSON estricto: comillas dobles, sin comentarios, sin comas finales.

Ejemplo de un elemento:
{ "id": "word-kot", "type": "word", "pl": "kot", "es": "gato", "examples": [{ "pl": "Mam kota.", "es": "Tengo un gato." }], "category": "animales", "level": "A1", "data": { "gender": "masculino", "plural": "koty" } }
<!-- /PROMPT -->

## Después de generar el archivo

1. Copia el JSON de ChatGPT (o guárdalo como `.json`).
2. En Polski Lab abre **Importar aprendizaje**, pega o selecciona el archivo y pulsa **Validar y ver vista previa**.
3. Revisa duplicados y conflictos y confirma. Si ChatGPT cometió errores de formato, la vista previa te indicará qué elemento falló.
