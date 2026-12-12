# Prompt: completar la forma perfectiva (y pasado/futuro) de los verbos

Sirve para que ChatGPT complete, **por lotes**, los verbos de tu biblioteca: les añade `aspect`, `aspectPair`, pasado, futuro y `tenseNotes`, y crea el verbo perfectivo (o imperfectivo) que les corresponde. Las listas salen del backup `polski-lab-backup-2026-11-28.json` (17 verbos, todos con solo presente). El formato está en [DATA_FORMAT.md](../DATA_FORMAT.md) y un ejemplo en [ejemplo-verbo-pracowac.json](examples/ejemplo-verbo-pracowac.json).

## Cómo usarlo

1. Haz un backup completo desde la app.
2. Copia el **prompt base** y, debajo, la **lista de un lote**. Envía un lote por conversación (si lo pides todo junto, ChatGPT suele cortar el JSON).
3. Guarda cada respuesta como `.json` e impórtala. En la vista previa:
   - Los verbos existentes aparecerán como **conflicto** (mismo id, distinto contenido): elige **Reemplazar**. La versión anterior queda en el historial.
   - Los perfectivos nuevos entran como **nuevos**. Si algún verbo ya existe con otro id, aparecerá como posible duplicado.
4. Contrasta las formas con una fuente fiable (Wiktionary, PolyChat). El tag `borrador-sin-revisar` marca lo no verificado.

## Prompt base

````
Necesito completar verbos de mi app de estudio de polaco (Polski Lab). Soy hispanohablante, nivel A1. Devuélveme SOLO un JSON válido, en un único bloque de código, sin texto adicional. Si dudas de alguna forma, dímelo después del JSON en una nota aparte; no inventes.

Te daré una lista de verbos que ya tengo (todos con solo presente). Para CADA verbo de la lista devuelve:

(A) El verbo existente COMPLETO, con el mismo "id", "pl", "es" y las mismas formas de presente que te doy (no las cambies), añadiendo: "aspect", "aspectPair", "past", "future" y "tenseNotes".
(B) Su verbo del otro aspecto como elemento nuevo, SOLO si existe un par real de uso común en A1-A2 (por ejemplo robić → zrobić). Si el par es dudoso o no existe, no crees el elemento (B) y pon "aspectPair": null explicando el motivo en "tenseNotes.future" o "explanation". Si el verbo perfectivo es solo un derivado con matiz (p. ej. popracować = trabajar un rato), no lo presentes como par: ponlo en "aspectPair" con la aclaración en "note".

Formato (obligatorio):
- Raíz: { "format": "polski-lab", "schemaVersion": 2, "source": "chatgpt", "items": [ ... ] }
- Cada elemento: "type": "verb", "id", "pl", "es", "level": "A1", "category": "verbos cotidianos", "tags": ["verbos", "<grupo>", "imperfectivo" o "perfectivo", "borrador-sin-revisar"], "source": "chatgpt", "explanation" (breve, en español, con la diferencia de aspecto si hay par), "examples" (4 ejemplos A1 {pl, es} con presente/pasado/futuro; si habla una mujer, aclararlo en "es" entre paréntesis).
- Pronunciación (solo en los elementos NUEVOS; en los existentes no la incluyas): "pronunciation_available": true, "pronunciation_language": "es", "pronunciation_approx_es" (sílaba tónica en mayúsculas), "pronunciation_ipa", "syllable_breakdown", "stressed_syllable" (entero desde 1), "pronunciation_notes".
- "data":
  - "infinitive": igual que "pl".
  - "aspect": "imperfective" o "perfective".
  - "aspectPair": null, o { "pl": "<infinitivo del otro aspecto>", "itemId": "<id del otro, si lo creas en este mismo JSON>", "note": "cuándo se usa cada uno" }. Los dos verbos del par deben apuntarse entre sí.
  - "conjugation":
    - "present": 6 personas como texto ("ja","ty","on_ona_ono","my","wy","oni_one"). En los perfectivos OMÍTELO (no tienen presente).
    - "past": "ja" y "ty" → { "m": "", "f": "" }; "on_ona_ono" → { "m": "", "f": "", "n": "" }; "my","wy","oni_one" → { "virile": "", "nonvirile": "" }.
    - "future": 6 personas con texto. Imperfectivo: "będę + infinitivo". Perfectivo: formas simples conjugadas (el «presente» del perfectivo tiene sentido de futuro).
  - "tenseNotes": { "present", "past", "future" } breves en español (sin "present" en perfectivos). Explica en el pasado que el polaco no distingue pretérito de imperfecto y que el género depende de quien habla.
- IDs de verbos nuevos: "verb-" + infinitivo sin diacríticos, con guiones (p. ej. verb-nauczyc-sie).
- Diacríticos polacos correctos (ą ć ę ł ń ó ś ź ż). JSON válido: comillas dobles, sin comas finales, sin comentarios.

Aquí está la lista (id · infinitivo · español · presente actual):
````

## Lotes

### Lote 1

```
- id `verb-pracowac` · pracować · «trabajar» · presente actual: pracuję, pracujesz, pracuje, pracujemy, pracujecie, pracują
- id `verb-mieszkac` · mieszkać · «vivir, residir» · presente actual: mieszkam, mieszkasz, mieszka, mieszkamy, mieszkacie, mieszkają
- id `verb-uczyc-sie` · uczyć się · «aprender; estudiar» · presente actual: uczę się, uczysz się, uczy się, uczymy się, uczycie się, uczą się
- id `verb-uzywac` · używać · «utilizar» · presente actual: używam, używasz, używa, używamy, używacie, używają
- id `verb-odpoczywac` · odpoczywać · «descansar» · presente actual: odpoczywam, odpoczywasz, odpoczywa, odpoczywamy, odpoczywacie, odpoczywają
```

### Lote 2

```
- id `verb-mowic` · mówić · «hablar» · presente actual: mówię, mówisz, mówi, mówimy, mówicie, mówią
- id `verb-jesc` · jeść · «comer» · presente actual: jem, jesz, je, jemy, jecie, jedzą
- id `verb-pic` · pić · «beber» · presente actual: piję, pijesz, pije, pijemy, pijecie, piją
- id `verb-sprzatac` · sprzątać · «limpiar, ordenar» · presente actual: sprzątam, sprzątasz, sprząta, sprzątamy, sprzątacie, sprzątają
- id `verb-podlewac` · podlewać · «regar» · presente actual: podlewam, podlewasz, podlewa, podlewamy, podlewacie, podlewają
```

### Lote 3

```
- id `verb-kopac` · kopać · «cavar» · presente actual: kopię, kopiesz, kopie, kopiemy, kopiecie, kopią
- id `verb-kosic` · kosić · «cortar el césped» · presente actual: koszę, kosisz, kosi, kosimy, kosicie, koszą
- id `verb-sadzic` · sadzić · «plantar» · presente actual: sadzę, sadzisz, sadzi, sadzimy, sadzicie, sadzą
- id `verb-grabic` · grabić · «rastrillar» · presente actual: grabię, grabiesz, grabi, grabimy, grabicie, grabią
- id `verb-wynosic` · wynosić · «sacar, llevar afuera» · presente actual: wynoszę, wynosisz, wynosi, wynosimy, wynosicie, wynoszą
```

### Lote 4

```
- id `verb-jezdzic` · jeździć · «andar, desplazarse habitualmente en un vehículo» · presente actual: jeżdżę, jeździsz, jeździ, jeździmy, jeździcie, jeżdżą
- id `verb-pojechac` · pojechać · «ir, viajar en un medio de transporte (una vez o en una ocasión concreta)» · presente actual: pojadę, pojedziesz, pojedzie, pojedziemy, pojedziecie, pojadą
```

Notas para los lotes:

- **jeździć** es de movimiento indeterminado (ir y volver, habitual). Sus pares son `jechać` (determinado, imperfectivo) y `pojechać` (perfectivo). Pídele a ChatGPT que lo explique en `aspectPair.note` y no lo trate como un par aspectual simple.
- **pojechać** ya es perfectivo: en el lote 4 hay que **omitir su presente**, ponerle `aspect: "perfective"` y su par imperfectivo (`jechać`). La biblioteca hoy le tiene un presente, que en realidad es su futuro; al reemplazarlo se pasa a `future`.
- **jeść**, **pić** y **mówić** tienen pares con matiz (`zjeść`, `wypić`, `powiedzieć`); verifica las notas.
