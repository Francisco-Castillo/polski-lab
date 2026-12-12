# Changelog

## [Sin publicar]

### Conjugación — listado por pares y un color por aspecto
- **Listado:** cada par imperfectivo/perfectivo es **una sola entrada** («jeść · zjeść») con sus dos etiquetas de color; al abrirla se ven los dos y se practican juntos. La búsqueda encuentra la entrada por cualquiera de los dos verbos y el contador sigue contando verbos.
- **El par se busca en los dos sentidos** (`findAspectPair` en `js/services/verbs.js`): por el `itemId` o el infinitivo que declara el propio verbo o por los verbos que lo declaran a él. Así la ficha y «Practicar con su par» funcionan igual partiendo del imperfectivo que del perfectivo, aunque solo uno de los dos tenga `aspectPair`. Solo se funden pares de aspecto contrario (jeździć y jechać, ambos imperfectivos, siguen separados y enlazados).
- **Colores:** imperfectivo = petróleo suave y perfectivo = amarillo suave (tokens `--asp-imp-*` y `--asp-per-*`, con modo oscuro). Se usan en las etiquetas del listado y de la ficha y para pintar suavemente las **columnas** de la tabla de cada aspecto, con una leyenda sobre la tabla.
- Sin cambios de formato de datos. Service Worker `v51`. Pruebas nuevas.

### Conjugación — botones de audio alineados
- En la tabla de conjugación, el botón de escuchar de cada forma queda alineado a la derecha de la celda (antes iba pegado al texto y quedaba desalineado según su longitud). Solo CSS y un `span` de texto. Service Worker `v50`.

### Conjugación — tiempos del par de aspecto en la misma tabla
- En la ficha de un verbo cuyo par (`aspectPair.itemId`) está en la biblioteca, la tabla, **Comparar** y el selector de **Tiempo** de «Practicar» incluyen también los tiempos del par: «Futuro imperfectivo» y «Futuro perfectivo» lado a lado; los del par siempre se rotulan con su aspecto (p. ej. «Presente imperfectivo» desde la ficha del perfectivo, que no tiene presente).
- Elegir un tiempo del par en «Practicar» practica el verbo del par con ese tiempo; «Practicar con su par» usa el tiempo de cualquiera de los dos.
- La lógica está en `mergedColumns` (`js/services/verbs.js`); no se inventan formas ni cambia el formato de datos. El botón principal pasa a llamarse «Practicar». Service Worker `v49`. Pruebas nuevas.

### Practicar — rediseño de la pantalla
- Deja de ser una lista de tarjetas iguales. Ahora hay tres niveles: **protagonista** (sesión a medias; si no, el reto de hoy; si ya está hecho, la sesión de estudio) con la única acción en coral; **Sesiones** en cuadrícula de tiles (2 columnas en móvil, 3 en tablet y 4 en escritorio) con icono, nombre y número de ejercicios, y **Explorar** (Supervivencia, Diario, Conjugación y Sonidos) como filas con flecha (2 columnas en escritorio).
- Un tile sin ejercicios se ve atenuado con «Nada por ahora» y sigue siendo tocable. En pantallas anchas cada tile muestra además su descripción.
- Solo cambian `js/views/practicar.js` y `css/components.css` (clases `.practice-hero`, `.tile-grid`, `.tile`, `.link-list`, `.row-link`, `.section-label`); todo con los tokens existentes, sin colores sueltos ni estilos en línea. Sin cambios de datos ni de lógica de sesiones. Service Worker `v48`.

### Conjugación — práctica por tiempo y por aspecto
- **Ficha del verbo → Practicar**: nuevo selector de **Tiempo** (solo los que tiene el verbo; un perfectivo no tiene presente) junto al de persona.
- **«Practicar con su par»**: si el verbo tiene `aspectPair.itemId` y el par está en la biblioteca con formas, mezcla ejercicios de los dos verbos.
- **Ejercicio de aspecto** (solo en esa práctica): «`zjem` · Ja · futuro: ¿de qué verbo es?», eligiendo entre el imperfectivo y el perfectivo. Usa solo formas documentadas; una forma de presente solo puede ser del imperfectivo. No se genera si falta el par, si tienen el mismo aspecto o si ambos verbos comparten la forma.
- La pista de los ejercicios de conjugación nombra el aspecto cuando el verbo lo documenta («comer · futuro · perfectivo»).
- Sin cambios de formato de datos ni de `schemaVersion`. Los fallos se guardan con tiempo y persona como antes. Service Worker `v47`. Pruebas nuevas en `tests/verbos.test.js`.
- Plantilla para completar los perfectivos con ChatGPT: `docs/prompt-perfectivos-chatgpt.md`.

### Mi diario — Etapa 7: cierre
- README con la sección «Mi diario». Revisión de objetivos táctiles (≥44 px), tabla de comparación con desplazamiento horizontal y precache completo del Service Worker. Sin cambios de código funcional ni de formato.

### Mi diario — Etapa 6: historial y progreso
- **Lista del Diario**: cuatro cifras reales arriba (entradas, palabras escritas, verbos utilizados y palabras nuevas) y, en «Detalle de tu progreso», barras de palabras por entrada (las últimas 12), los verbos que has usado (con en cuántas entradas) y cuántas entradas tienen versión corregida.
- **Comparar entradas**: eliges dos (por defecto, la más antigua y la más reciente) y ves, en orden cronológico, palabras, frases, palabras distintas, verbos distintos, conectores y errores marcados, con el cambio y una frase neutra («5 palabras más, 2 verbos más…»; sin crecimiento no se juzga), más los dos textos originales.
- **Cómo se cuenta**: los verbos se reconocen por su infinitivo o su presente usando los verbos con tabla de tu biblioteca; una forma que podría ser de dos verbos no se cuenta, y el pasado no se reconoce (no está en las tablas). Las palabras nuevas son las guardadas desde el diario (`newWords`). No hay puntuaciones ni notas.
- Solo lee las entradas: no se modifica ninguna. Sin cambios de `schemaVersion` ni de IndexedDB. Archivos nuevos: `js/services/journal-progress.js`, `js/views/diario-progreso.js`. Service Worker `v44`. Pruebas nuevas.

### Mi diario — Etapa 5: corrector
- **«Corregir mi texto»** en cada entrada guardada. Muestra sugerencias que aceptas o rechazas **una a una**; el texto corregido se recalcula con lo aceptado, se ve al lado del original y se guarda aparte (`corrected` + historial `corrections`). El original no se toca nunca.
- **Reglas locales** (solo lo que se puede garantizar con los verbos de tu biblioteca): pronombre + infinitivo (*ja pracować* → *ja pracuję*), pronombre + forma de otra persona (*ja pracujesz*), infinitivo suelto (aviso: eliges la persona, no se corrige solo), diacríticos faltantes con una única lectura conocida (informativo: «no es un error»), palabra repetida, mayúscula inicial y signo final. Quitar el pronombre (*Dzisiaj pracuję*) es una sugerencia de **estilo** aparte. No revisa casos, género ni orden de palabras, y lo dice.
- **Puente con ChatGPT** (opcional, sin API): «Copiar el prompt» (texto + nivel + reglas + formato JSON; la pantalla avisa de que copia tu texto), pegas la respuesta y la app la valida (JSON, tamaños, categorías, fragmentos que deben aparecer exactamente una vez en tu texto) y la trata siempre como texto. Aporta corrección, versión mejorada con traducción y vocabulario nuevo (cada palabra, a tu vocabulario como borrador sin revisar, origen `chatgpt`).
- **Errores (opcional)**: una casilla, desmarcada por defecto, añade las sugerencias aceptadas a Errores (`rule` o `external`, con `journalId`, y en conjugación con verbo, tiempo y persona para «Tus puntos débiles»).
- Sin cambios de `schemaVersion` ni de IndexedDB (usa los campos de la etapa 1). Archivos nuevos: `js/services/journal-checker.js`, `js/views/diario-corrector.js`. Service Worker `v43`.

### Mi diario — Etapa 4: diccionario contextual
- **«Diccionario»** en Nueva entrada (panel desplegable): escribes una palabra o expresión en español (o en polaco) y ves cómo se dice, con ejemplo y traducción. Busca por todas las palabras, sin diferenciar mayúsculas ni diacríticos («mucho calor» → *bardzo gorąco*). También puedes **consultar lo que tienes seleccionado** en el texto.
- **Solo cuando lo pides**: consultar no cambia ni traduce tu texto. **«Insertar en el texto»** pone la expresión en el cursor (o reemplaza solo la selección que consultaste). **«Guardar en mi vocabulario»** la añade a la biblioteca (origen `polskilab`, marcada `borrador-sin-revisar`), sin duplicar si ya existe, y la entrada la anota en `newWords` y la muestra como «Palabras nuevas».
- Fuentes: tu biblioteca (palabras, frases y verbos con traducción; gana si algo está en los dos sitios) y el **banco básico `docs/packs/expresiones-diario-a1.json`** (50 expresiones A1: clima, estados, rutina, tiempo, opinión y lugares), que se consulta sin importarlo y entra en la caché offline. Es un borrador pendiente de tu revisión.
- Sin resultados, la app lo dice. Sin cambios de `schemaVersion` ni de IndexedDB. Archivos nuevos: `js/services/journal-dictionary.js`, `js/views/diario-diccionario.js`. Service Worker `v42`.

### Mi diario — Etapa 3: banco de verbos
- **«Banco de verbos»** en Nueva entrada (panel desplegable bajo el editor): buscas un verbo de tu biblioteca (en polaco o español, sin diacríticos), ves su traducción, su tipo (aspecto, irregular y grupo, según las etiquetas del verbo), la tabla de presente, ejemplos con traducción y su explicación. **Tocar una forma la inserta en el texto, en el cursor**; no sales del editor ni se pierde lo escrito.
- Solo muestra las formas guardadas en el verbo: nunca las genera por reglas. Los verbos sin presente no entran en el banco.
- **Paquete `docs/packs/verbos-diario-a1.json`**: los 15 verbos pedidos (być, mieć, pracować, jeść, pić, robić, iść, jeździć, czytać, oglądać, słuchać, lubić, chcieć, mieszkać, odpoczywać) con presente y 2 ejemplos cada uno. Va a la **bandeja** (nada llega a la biblioteca sin aprobarlo; un verbo que ya tienes llega como conflicto, sin sobrescribir). Es un borrador marcado `borrador-sin-revisar`, pendiente de contrastar con una fuente fiable. Se incluye en la caché offline.
- Una prueba compara el paquete con una tabla de formas escrita aparte. Sin cambios de `schemaVersion` ni de IndexedDB. Archivos nuevos: `js/services/journal-verbs.js`, `js/views/diario-verbos.js`. Service Worker `v41`.

### Mi diario — Etapa 2: escritura guiada y niveles
- **Nueva entrada**: chips con 8 temas (Mój dzień, Moje uczucia, Moja rodzina, Moje hobby, Jedzenie, Pogoda, Moje plany, Moje wspomnienia). Al elegir uno aparece **una pregunta por vez** en polaco con su traducción; puedes responder, saltarla, volver atrás, **añadir la respuesta al texto** (o todas) o cerrar la guía y escribir libremente. Nada es obligatorio y nada se escribe en el editor sin pulsar el botón.
- **Nivel de escritura** (1 Básico, 2 Intermedio, 3 Expresivo): orienta con un objetivo y un aviso breve que cambia con tu texto; el nivel 2 ofrece los conectores i, ale, ponieważ, potem y również, y el 3 fórmulas como «Myślę, że…». Al tocar uno se inserta en el cursor (con un ejemplo y su traducción). El nivel elegido se recuerda en este dispositivo (LocalStorage) y no bloquea nada.
- La entrada guarda tema, nivel y las respuestas con contenido (campos opcionales de la etapa 1); al abrirla se muestran. El Markdown del diario usa el nombre del tema.
- Archivos nuevos: `js/services/journal-topics.js` (temas, niveles, ayudas; sin DOM) y `js/views/diario-guia.js`. Las preguntas y ejemplos son contenido en borrador pendiente de tu revisión. Sin cambios de `schemaVersion`. Pruebas nuevas (unitarias y de interfaz). Service Worker `v40`.

### Mi diario — Etapa 1: datos de la escritura guiada
- Las entradas del diario admiten campos **opcionales** nuevos: `topic`, `level` (1 a 3), `answers`, `corrections` y `newWords` (ver DATA_FORMAT.md). Las entradas anteriores siguen siendo válidas y no se modifican; `schemaVersion` sigue en 2.
- `createEntry` acepta tema, nivel y respuestas; `updateEntry` permite añadir `corrections` y `newWords`. El original, la fecha, el id, el tema, el nivel y las respuestas no se pueden cambiar tras crear la entrada.
- La exportación en Markdown incluye tema, nivel, respuestas y correcciones. El JSON y el backup ya los transportaban (guardan la entrada completa). Sin cambios en la interfaz. Pruebas nuevas en `tests/diario.test.js`. Service Worker `v39`.

### Evolución interactiva — E8: diálogos interactivos
- En cada situación de Supervivencia, junto a cada diálogo: **«Practicar como …»** (un botón por papel). La otra persona habla en burbujas (con botón para escucharla) y tú respondes tu turno: ordenas la frase (3 o más palabras), eliges entre otras líneas reales de la situación (respuestas cortas) o escribes (si no hay suficientes líneas).
- Un turno no toca repasos ni crea errores (no es un elemento de la biblioteca), pero cuenta como respuesta en el mapa de conocimientos y en la actividad; el resumen muestra lo que fallaste. Sin cambios de IndexedDB ni de `schemaVersion` (nuevo `mode: "dialogue"`, documentado). Pruebas nuevas. Service Worker `v38`.

### Evolución interactiva — E7: conjugación
- **Elegir la forma**: «Ja ___ (pracować)» con 4 opciones, todas formas de la propia tabla del verbo (otras personas y otros tiempos); nada inventado, y sin ejercicio si la tabla no tiene 3 formas distintas. Los verbos nuevos u olvidados se practican más eligiendo (70 %/60 %), los consolidados menos (30 %) y los dominados siempre escribiendo.
- **Ronda rápida de 5** en la pantalla de Conjugación (modo `conjugation` con 5 pasos).
- Las elecciones cuentan en «Tus puntos débiles», en el mapa (conjugaciones) y en los errores con su tiempo y persona. Sin cambios de IndexedDB ni del formato. Pruebas nuevas. Service Worker `v37`.

### Evolución interactiva — E6: repaso adaptativo
- **Reintento en la sesión**: un fallo reaparece 3 pasos después («Otra vez: ahora con calma»), una sola vez por elemento y sesión. Lo escrito se reintenta eligiendo (más fácil); lo ordenado se vuelve a desordenar. Es solo práctica: no cambia el repaso, no crea errores y no cuenta en el resumen, el mapa de conocimientos, el seguimiento de conjugación ni el informe.
- **Mezcla según tus errores**: con 5 o más errores abiertos, la sesión de estudio da más sitio a la práctica de errores (+1, o +2 con 10 o más) y algo menos al repaso genérico; esos elementos reciben su ejercicio específico en lugar de un repaso.
- Sin cambios de IndexedDB ni de `schemaVersion` (campos opcionales `retry` en pasos y resultados, documentados). Pruebas nuevas. Service Worker `v36`.

### Evolución interactiva — E5: constructor de frases
- **Palabras de más** al ordenar frases que ya dominas (1 o 2, tomadas de otras frases de tu biblioteca, sin puntuación ni repetir las de la frase; nunca se inventan). Lo que aún estás aprendiendo se ordena sin distractores.
- **Las fichas viajan** desde su sitio hasta la frase y de vuelta (animación de transform; sin efecto con «reducir movimiento»).
- **Al fallar**, cada ficha se marca como bien o mal colocada respecto a la respuesta más parecida.
- **«Oír cada palabra»**: al tocar una ficha suena (apagado por defecto; se recuerda en este dispositivo, no viaja en los backups).
- Sin cambios de IndexedDB ni del formato (`distractors` es un campo opcional del ejercicio dentro de la sesión). Pruebas nuevas. Service Worker `v35`.

### Evolución interactiva — E4: actividad real
- **«Tu semana»** en Inicio: una burbuja por día (lunes a domingo), hoy resaltado, con las respuestas de hoy y de la semana y los minutos activos estimados.
- **«Tu actividad»** en Progreso: mapa de 5 semanas (columnas) × 7 días con intensidad por respuestas y leyenda, con texto accesible por día. «Últimos 7 días» pasa a llamarse «Repasos de los últimos 7 días» (sigue igual, basado en el historial de repasos).
- Todo se calcula desde las respuestas de las sesiones (`results[].at`), sin guardar datos nuevos ni puntos. Las sesiones anteriores a esta versión también cuentan. Pruebas nuevas (incluido el cambio de hora). Service Worker `v34`.

### Evolución interactiva — E3: sesión de 5 minutos y reto del día
- **Sesión de 5 minutos** (`quick`): unas 8 preguntas mezcladas (repaso, errores, recuperación, frases y conjugación), con tope duro.
- **Reto del día** (`daily`): 5 preguntas fijadas por la fecha local (un repaso, un error, una conjugación, una escucha si hay voz polaca y una frase). Se retoma si quedó a medias y no se repite al terminarlo; sin racha ni avisos. Guarda `dayKey` en la sesión.
- Inicio: bloque «Hoy» con ambos (no suma otro botón coral); ambos aparecen también en Practicar. Al terminar, «Una más (5 min)».
- Sin cambios de IndexedDB ni de `schemaVersion` (nuevos valores de `mode`, documentados). Pruebas nuevas y de interfaz. Service Worker `v33`.

### Evolución interactiva — E2: nuevos ejercicios
- **Elegir** la traducción entre 4 opciones (distractores de la propia biblioteca, mismo tipo y categoría primero; nunca sinónimos ni la misma traducción), **emparejar** 5 palabras con su traducción (refuerza, nunca crea errores), **completar** la palabra en uno de sus ejemplos (solo si aparece tal cual) y **dictado** (solo si el dispositivo tiene voz polaca).
- **Selección por dominio**: lo nuevo, olvidado o en aprendizaje se practica eligiendo; lo consolidado o dominado, escribiendo (a veces completando o con dictado). Las sesiones de estudio incluyen un emparejar cuando hay 4 palabras en aprendizaje libres.
- Sin cambios de IndexedDB ni de `schemaVersion`: los nuevos `kind` viven solo en la cola de la sesión (documentado en DATA_FORMAT.md). Pruebas nuevas en `tests/interactivos.test.js` y la prueba de interfaz recorre elegir y emparejar. Service Worker `v32`.

### Evolución interactiva — E1: fluidez
- Transición de entrada entre pasos, fichas del constructor con «pop» al colocarse, sacudida en el error y check animado en el acierto, anillo que se dibuja. Todo con CSS y respetando «reducir movimiento».
- Menos toques: tras un acierto, «Bien» es el botón principal y «Me costó»/«Fácil» son opcionales; el tipo de error se sugiere y se cambia desde un bloque plegado.
- Fin de sesión: anillo y contadores animados, y los elementos que fallaste. Sin cambios de datos. Service Worker `v31`.

### Inicio
- Pequeña bandera de Polonia junto al nombre en la cabecera de Inicio (SVG propio, sin emojis). Service Worker `v30`.

### Audio al cambiar de pantalla
- Al navegar a otra pantalla se detiene el audio que siga sonando (voz del dispositivo y grabaciones). Una grabación que aún se estaba cargando tampoco suena si ya se cambió de pantalla. Service Worker `v29`.

### Sin gesto de deslizar entre pantallas
- Se desactiva el deslizamiento lateral que navega atrás/adelante en iPhone (`overscroll-behavior-x: none` y cancelación del toque que empieza en los 20 px del borde). Service Worker `v28`.

### Sonidos polacos: grabaciones
- Los sonidos ą, ć, ę, ł y ń tienen 3 palabras cada uno grabadas por una hablante nativa (`audio/sonidos/*.m4a`, ≈ 830 KB en total, precacheadas: funcionan sin conexión). Aparecen como «Grabaciones» en el detalle del sonido. Son un recurso de la app, no datos del usuario (no entran en IndexedDB ni en los backups). Cada clip es la palabra dicha tres veces. Los demás sonidos siguen solo con la voz del dispositivo. El detalle ya no dice «aún no hay contenido» si el sonido tiene grabaciones, y esos sonidos no salen atenuados en la lista. Service Worker `v27`.

### Practicar
- Cada tarjeta del menú Practicar lleva un icono distintivo (7 iconos nuevos de línea en el set propio: capas, repaso, bloques, intercambio, tabla, rayo y salvavidas). Service Worker `v25`.

### Diario
- «Tu producción en el tiempo» pasa a ser un bloque plegable, ubicado antes de la lista de entradas, con la tabla en un área de altura máxima con desplazamiento y cabecera fija. Service Worker `v24`.

### Nueva tipografía
- Se reemplaza Fraunces (serif) y la fuente del sistema por **Nunito** (redondeada, SIL OFL, autoalojada y precacheada) en todo el texto, para un aspecto más amable al estilo de las apps de idiomas. Mismos rangos latín y latín extendido (cubre los diacríticos polacos). Licencia en `docs/licenses/Nunito-OFL.txt`. Títulos y textos destacados en peso 800. Service Worker `v23`.

### Sin zoom en iPhone
- Se bloquea el zoom por pellizco y por doble toque (`maximum-scale=1, user-scalable=no`, `touch-action: manipulation` y cancelación de los eventos `gesture*`, que es lo que Safari sí respeta). Los campos ya usan 17 px, así que tampoco hay zoom al enfocarlos. Service Worker `v21`.

### Ajustes de Conjugación y audio
- **Conjugación**: más espacio entre el buscador y el resto; selector para ordenar los verbos (A → Z / Z → A); la tabla de la ficha ya no se sale de la caja en móvil (letra y relleno más compactos y desplazamiento horizontal si hace falta).
- **Audio**: `speak()` elige la voz sin esperar cuando las voces ya están cargadas (Safari exige llamar a `speak` dentro del gesto del usuario), precarga las voces al arrancar y mantiene viva la locución. Service Worker `v20`.

### Conjugación de verbos — fase 4: seguimiento
- **Tiempo y persona en los errores**: los ejercicios de conjugación llevan `tense` y `person` y, al fallar, el error los guarda (campos opcionales de `mistakes`; sin cambio de `schemaVersion`; los errores anteriores siguen válidos y viajan en los backups tal cual).
- **«Tus puntos débiles»** (en Conjugación): respuestas correctas por persona y por tiempo, calculadas desde las sesiones (sin guardar nada nuevo). Solo se valora con 5 o más respuestas; «Para reforzar» marca la peor valorada con algún fallo. Lista de errores por repasar con su persona y tiempo.
- **«Practicar mis errores de conjugación»**: un ejercicio por cada verbo, tiempo y persona fallados sin resolver, del más repetido al menos; resuelve errores como la práctica de errores. La práctica de errores general también regenera el tiempo y la persona exactos.
- Nuevo `js/services/conjugation.js` (lógica pura, con pruebas). Service Worker `v19`.

### Conjugación de verbos — fase 3: práctica
- **Modo «Práctica de conjugación»** (Practicar): completa la forma de una persona, tiempo y género de tus verbos con tabla («Ja (mujer) ___ (pracować)») y de la forma al pronombre («¿Qué pronombre va con «pracujemy»?»; se aceptan todas las personas que comparten esa forma). Reparte entre los verbos que menos dominas y mezcla la traducción del infinitivo (es→pl / pl→es).
- **«Practicar este verbo»** en la ficha, con selector de persona.
- **Formas que solo se distinguen por un diacrítico** (piszę / pisze): no se acepta la de otra persona escrita sin acento; si no hay otra persona igual, escribir sin diacríticos sigue valiendo.
- En el pasado, el género o número fija el pronombre aceptado (`ona pracował` no es válido para «On»).
- Las respuestas cuentan en el repaso del verbo, en los errores (categoría conjugación) y en el mapa de conocimientos, sin mecanismos nuevos. Las sesiones usan `mode: "conjugation"` (documentado en DATA_FORMAT.md; sin cambio de `schemaVersion`). Service Worker `v17`.

### Conjugación de verbos — fase 2: sección y ficha
- **Sección «Conjugación de verbos»** (`#/conjugacion`, desde Practicar y, en escritorio, la barra lateral): lista de los verbos de la biblioteca con búsqueda (sin distinguir diacríticos), aspecto y dominio.
- **Ficha del verbo** (`#/conjugacion/<id>`): tarjeta del verbo, aspecto y par aspectual (enlace si el par está en la biblioteca), explicación, pronunciación, tabla de **Presente**, **Pasado** (una línea por género/número) y **Comparar** (presente y pasado lado a lado), notas de cada tiempo y ejemplos. Solo muestra lo que hay en los datos.
- `conjugationTable` y `tensesOf` en `js/services/verbs.js` (lógica pura, con pruebas). Sin cambios de formato de datos ni de IndexedDB. Service Worker `v16`.

### Verbos: formato de datos (fase 1 de «Conjugación de verbos»)
- **Pasado con género y número**: en `data.conjugation.past` cada persona puede ser un objeto (`m`/`f`/`n` en singular, `virile`/`nonvirile` en plural). El texto sigue siendo válido. Nuevos campos opcionales `data.aspectPair` y `data.tenseNotes`; `aspect` acotado a `imperfective`/`perfective` (otros valores: advertencia). Sin cambio de `schemaVersion` (ver DATA_FORMAT.md §7).
- **Validación**: errores por claves de género incorrectas, objetos vacíos y variantes fuera del pasado; advertencias por variantes que faltan, tiempos o aspectos desconocidos, perfectivo con presente e infinitivo distinto de `pl`.
- **`js/services/verbs.js`** (nuevo): `formsOf`, `flatForm`, `flattenConjugation`, `formRows`. Los ejercicios de completar y de transformar y la ficha del verbo lo usan, así que no cambian con los verbos antiguos. La ficha muestra una fila por género y la nota del tiempo.
- Ejemplo `docs/examples/ejemplo-verbo-pracowac.json` y pruebas en `tests/verbos.test.js`. Service Worker `v15`.
- Sin pantallas nuevas todavía.

### Rediseño visual — Etapa 5: pulido y verificación
- **Coral en la acción principal de las pantallas restantes** (formulario, importar, exportar, bandeja, errores, objetivos, informe, ajustes al haber actualización, supervivencia, mapa vacío). Los modales mantienen petróleo.
- **Sin estilos en línea**: sustituidos por clases de utilidad (`.wrap`, `.center`, `.row-touch`, `.text-bad`, `.text-warn`); solo quedan anchos y alturas calculados de las barras de progreso.
- **Táctil y teclado**: chips y segmentados de 44 px, etiquetas de 12 px como mínimo, margen de desplazamiento sobre la barra inferior, formularios con ancho máximo en escritorio.
- **Tema**: el color de la barra del navegador sigue al tema forzado desde Ajustes (antes solo al del sistema). Los enlaces con clase ya no cambian de color por el estilo global al pasar el ratón.
- **Auditoría automática de 27 pantallas** (un h1, nombres accesibles, campos etiquetados, iconos decorativos, sin estilos en línea, un solo botón coral) y pruebas estáticas de tokens (sin colores sueltos), tamaños táctiles y `theme-color`. Service Worker `v14`.

### Rediseño visual — Etapa 4: experiencias de aprendizaje
- **Vocabulario**: tarjeta con la palabra polaca destacada (serif grande), traducción diferenciada, etiquetas de nivel y categoría, indicador de dominio de 4 puntos y reproductor; en el detalle, en las tarjetas de contenido nuevo y, en miniatura (nivel + dominio), en cada fila de la biblioteca.
- **Pronunciación**: bloque propio con la aproximación en español destacada, sílabas con la tónica subrayada, IPA y notas, y la advertencia de que es una ayuda. **Reproductor con indicador de reproducción** (ecualizador) mientras suena; control de velocidad siempre visible; sin animación si el sistema pide movimiento reducido.
- **Ejercicios**: pregunta en tarjeta destacada; botón coral en la acción principal de cada paso (Comprobar, Bien, Continuar, Entendido, Siguiente); feedback con icono, texto y color (también en «Escuchar y elegir», que marca la opción correcta y la elegida).
- **Progreso y mapa**: anillo de elementos dominados en Progreso, iconos por categoría en el mapa, fichas de sonidos en serif.
- Una sola acción coral por pantalla (comprobado en la prueba de interfaz). El evento `start` del sintetizador se usa para el indicador (`onStart` en `speak()`). Sin cambios de lógica de práctica.

### Rediseño visual — Etapa 3: dashboard y nombre
- **Inicio rediseñado**: saludo según la hora (con tu nombre) y nivel declarado; tarjeta principal «Hoy toca» con la práctica recomendada y el botón coral «▶ Empezar sesión» que la inicia directamente; objetivo semanal, tarjetas de repasos y errores, progreso con anillo (elementos dominados) y accesos rápidos al diario, sonidos, supervivencia, mapa, objetivos e importar. Primer uso con bienvenida y botón coral «Importar aprendizaje». Sesión a medias: «Continuar» en la tarjeta principal.
- **Campo «Tu nombre»** en Ajustes (opcional; solo en este dispositivo, fuera de backups, importaciones e informe).
- Recomendación de práctica como función pura y probada (`services/dashboard.js`). Colores nuevos de la tarjeta principal en `tokens.css` (claro y oscuro, con contrastes comprobados incluido el coral sobre ella). Service Worker `v12`.

### Rediseño visual — Etapa 2: marca y navegación
- **Marca**: isotipo propio (globo con la «ł») y nombre «Polski Lab» con presencia en Inicio, en la pantalla de arranque y en la barra lateral. Iconos PNG regenerados (192, 512, maskable y Apple), ahora en petróleo y crema; el icono de la pantalla de inicio del iPhone solo cambia al volver a añadir la app.
- **Iconos propios**: 20 iconos de línea (nuevos: avance, diario, supervivencia, objetivos, mapa, bandeja, favorito, historial, comprobar…).
- **Navegación**: barra inferior con icono, etiqueta y píldora en la pestaña activa; desde 1024 px, barra lateral con la marca, las 5 secciones y accesos secundarios, y contenido centrado (ancho 640 / 720 / 920 px). Cabeceras fijas, modales centrados en pantallas anchas, avisos y botón flotante ajustados a la barra lateral.
- Pruebas: iconos usados existen y son rutas válidas, isotipo coherente, PNG con la paleta, reglas de navegación (barra lateral solo desde 1024 px) y estado de la navegación en la interfaz. Service Worker `v11`.

### Rediseño visual — Etapa 1: fundamentos
- Nueva identidad «cuaderno de laboratorio»: paleta crema, verde petróleo, coral (solo acción principal), salvia y amarillo; modo oscuro equivalente. Tokens en `css/tokens.css` con los nombres antiguos como alias.
- Tipografía: títulos en **Fraunces** autoalojada (latín + latín extendido, ≈ 70 KB, precacheada, licencia OFL en `docs/licenses/`) y texto en la fuente del sistema.
- Componentes restilizados solo con CSS (tarjetas, botones con estados hover/active/focus/disabled, formularios, chips, segmentados, listas, progreso, ejercicios, reproductor, modales, avisos, navegación inferior con indicador). Clase nueva `.btn-cta` (coral) lista para usarse en las siguientes etapas.
- `theme-color` y colores del manifest actualizados. Sin cambios de lógica ni de marcado en las vistas. Service Worker `v10`.
- Pruebas nuevas (`tests/design.test.js`): modo oscuro coherente, variables definidas, contrastes WCAG AA, regla del coral, sin gradientes, fuente y licencia.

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
