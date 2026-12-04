# Importación y exportación

Código: [js/services/importer.js](js/services/importer.js), [js/services/exporter.js](js/services/exporter.js), [js/services/csv.js](js/services/csv.js). Formato: [DATA_FORMAT.md](DATA_FORMAT.md). Prompt para ChatGPT: [docs/prompt-chatgpt.md](docs/prompt-chatgpt.md).

## Importar (pantalla «Importar aprendizaje»)

Entrada: archivo `.json` / `.csv`, JSON pegado o líneas de texto `polaco = español` (límite 5 MB, 5000 elementos). El contenido se trata siempre como texto; nunca se ejecuta ni se inserta como HTML.

Pasos, en este orden, y **nada se guarda hasta el último**:

1. **Leer**: tamaño, JSON válido (o CSV → se convierte al sobre JSON estándar y sigue el mismo camino).
2. **Versión**: se migra si es antigua; se rechaza si es más nueva que la app.
3. **Validar** estructura. Los errores de un elemento solo lo marcan como *no válido*; los errores del sobre bloquean todo.
4. **Clasificar** cada elemento:

| Estado | Criterio | Acción por defecto |
|---|---|---|
| Nuevo | id y contenido no existen | Añadir |
| Sin cambios | mismo id, mismo contenido | Omitir |
| Conflicto | mismo id, distinto contenido | Conservar el mío (también: Reemplazar, Conservar ambos) |
| Posible duplicado | otro id, mismo tipo y polaco (sin diacríticos ni mayúsculas) | Omitir (o Añadir) |
| Repetido en el archivo | mismo tipo y polaco que otro del mismo archivo | Omitir |
| No válido | falla la validación | Omitir |

5. **Vista previa**: conteos, problemas, selección por categoría y acción por conflicto.
6. **Destino** (modo «Añadir a mi biblioteca»):
   - **Enviar a la bandeja**: guarda los elementos seleccionados para revisarlos después (ver «Bandeja»). No cambia la biblioteca.
   - **Importar directamente**: confirmar y aplicar en **una sola transacción** (todo o nada). Después se muestra un informe.

**Líneas `polaco = español`**: una entrada por línea, con espacios alrededor del `=`. Si alguna línea no cumple el formato, se informa como JSON inválido. El tipo es una suposición (varias palabras o puntuación final → frase; si no, palabra) que se puede corregir en la bandeja.

### Bandeja de entrada («Biblioteca → Bandeja»)

Almacén `inbox` de IndexedDB. Es el paso intermedio entre importar y tener algo en la biblioteca.

- Solo entran los elementos **nuevos, en conflicto o posibles duplicados** (se omiten los no válidos, los idénticos a los que ya tienes, los repetidos del archivo y lo que ya espera en la bandeja). Cada entrada conserva su `origin` (procedencia) e `id`.
- Se puede **clasificar** (tipo, categoría, nivel) y se revalida.
- **Aprobar**: cada entrada se vuelve a comparar con la biblioteca *de ese momento* (pudo cambiar). Nuevos → se añaden. Conflictos y duplicados → hay que elegir (conservar el mío, reemplazar, conservar ambos, añadir u omitir); **sin elección siguen pendientes y no se toca nada**. Los reemplazos dejan la versión anterior en el historial. Biblioteca, historial y estado de la bandeja se escriben en una sola transacción.
- **Descartar** deja la entrada como descartada (recuperable). «Limpiar registro» quita las ya decididas del registro de la bandeja; nunca toca la biblioteca.
- **La bandeja no se incluye en los backups**: lo pendiente no está respaldado hasta aprobarlo. Exportar lo avisa.

Reglas de fusión:
- Sin `id`, se genera uno determinístico (`tipo-polaco-sin-acentos`): reimportar el mismo archivo no duplica.
- Sin `source`, se usa el del sobre o `imported`.
- **Reemplazar** guarda antes la versión anterior en el historial de cambios y conserva tu fecha de creación, tu estado de aprendizaje y tus notas si el archivo no los trae. El progreso de repaso no se toca.
- **Conservar ambos** guarda la versión importada con id `…-importado`.
- Repasos, errores, entradas de diario y versiones anteriores existentes nunca se sobrescriben; solo se añaden los que faltan. Las sesiones sin terminar no se importan.
- Los ajustes del archivo no se aplican en modo fusión.

### Restaurar (reemplazar todo)
Modo explícito para recuperar un backup. Pide confirmación, **descarga antes un backup del estado actual** (si se cancela, no se restaura) y sustituye biblioteca, repasos, errores, sesiones, diario y versiones anteriores (no la bandeja); aplica los ajustes exportables (tema, nuevos por sesión).

### Integridad
Si el archivo trae `checksum` y no coincide, la importación se bloquea salvo que el usuario marque explícitamente que acepta el riesgo.

## Exportar (pantalla «Exportar»)

| Opción | Contenido |
|---|---|
| Backup completo | `backup`: elementos, repasos, errores, sesiones, diario, versiones anteriores y ajustes |
| Biblioteca / Vocabulario / Frases / Gramática / Verbos / Ejercicios / Categoría | Solo `items` filtrados |
| Errores | `mistakes` (`items` vacío) |
| Diario | `journal` (`items` vacío), en JSON; también Markdown legible (solo lectura; incluye tema, nivel, respuestas guiadas y correcciones si existen) |
| Progreso | `reviews` y `sessions` (`items` vacío) |
| CSV | Vocabulario y frases |
| Markdown | Gramática, apuntes y situaciones (solo exportación) |

- Todos los JSON llevan `checksum`. Se exportan los registros tal cual están guardados, así los campos desconocidos sobreviven al ida y vuelta.
- Errores y progreso son complementos: se importan sobre una biblioteca con los mismos ids. Para mover todo a otro dispositivo, usa el backup completo.
- En iPhone se usa el menú de compartir cuando está disponible; si no, descarga directa.

### CSV
Columnas: `id, tipo, polaco, español, ejemplo_pl, ejemplo_es, categoria, nivel, etiquetas (separadas por |), origen`. Al importar se aceptan también encabezados `pl`, `polish`, `es`, `spanish`, `traduccion`, `type`, `category`, `level`, `tags`, `source`; delimitador `,`, `;` o tabulador. Es un formato con pérdida (sin conjugaciones, historial ni estadísticas).

### Markdown / TXT
Por ahora solo exportación de Markdown. Importar `.md` o `.txt` muestra un aviso y no se admite.

## Backups: historial, recordatorio y verificación

- Cada backup completo (y el «backup previo» antes de restaurar) se anota en el almacén `meta` (clave `backups`): fecha, tipo, nombre, tamaño, conteos y huella. **Solo metadatos**: los archivos están donde la persona los guardó. Máximo 30 anotaciones.
- **Recordatorio**: en Inicio, al abrir la app, si hay **cambios sin respaldar** (elementos, errores, repasos o sesiones posteriores al último backup) y pasaron los días elegidos en Ajustes (3, 7, 14, 30 o nunca), o nunca se hizo un backup. No hay notificaciones en segundo plano.
- **Verificar un backup** (Ajustes): lee, migra y valida un archivo y comprueba su huella **sin restaurar** ni cambiar nada.
- **Protección del almacenamiento**: Ajustes muestra si el navegador protegió los datos y permite pedirlo (`navigator.storage.persist()`); el navegador puede no concederlo.
- Polski Lab **no tiene copia automática en la nube**. El backup en archivo es la única copia fiable fuera del dispositivo.

## Historial de cambios (versiones anteriores)

Almacén `changes`. Antes de modificar el **contenido** de un elemento (texto, traducción, explicación, ejemplos, categoría, nivel, etiquetas, datos o notas) se guarda su versión anterior en la misma transacción; también al reemplazarlo en una importación o al eliminarlo. Cambiar el estado de aprendizaje o el favorito no genera versiones. Máximo 20 por elemento. Se consultan en el detalle del elemento y en Biblioteca → Historial de cambios, donde se pueden restaurar (restaurar devuelve el contenido y conserva el estado y el favorito actuales; la versión actual queda guardada, así que se puede deshacer; un elemento eliminado se recrea con su id).

## Búsqueda global

Pantalla Buscar (lupa en Inicio y Biblioteca). Busca en polaco, español, explicación, ejemplos, notas, categoría y etiquetas de los elementos, y en los errores; sin distinguir mayúsculas ni diacríticos. Orden por relevancia (coincidencia exacta > empieza por > contiene > resto de campos). Filtros: tipo, nivel, origen, etiqueta, fecha de incorporación y favoritos (los filtros propios de elementos limitan la búsqueda a elementos). También busca en el diario (texto original, versión corregida y explicaciones).

## Paquetes de contenido (supervivencia)

El banco de verbos del diario funciona igual con `docs/packs/verbos-diario-a1.json` (15 verbos, borrador sin revisar; botón dentro del panel «Banco de verbos»). El corrector del diario («Corregir mi texto») no envía nada: su puente con ChatGPT copia un prompt al portapapeles por decisión de la persona y valida la respuesta que ella pega (JSON, tamaño limitado, tratado siempre como texto). Las correcciones guardadas viajan en `journal` (`corrected`, `corrections`) y los errores aceptados en `mistakes` (detección `rule` o `external`, con `journalId`). El diccionario del diario consulta `docs/packs/expresiones-diario-a1.json` directamente (no se importa); «Guardar en mi vocabulario» crea el elemento en la biblioteca sin duplicar. Supervivencia → «Enviar el paquete de ejemplo a la bandeja» lee `docs/packs/supervivencia-a1.json` (incluido en la caché offline) y lo pasa por el mismo análisis que cualquier importación: lo nuevo entra en la **bandeja**; nada llega a la biblioteca hasta aprobarlo, y lo que ya tienes (mismo id o mismo tipo y polaco) aparece como idéntico o como posible duplicado, sin sobrescribir. Es un borrador sin revisar (ver DATA_FORMAT.md). Los diarios exportados se pueden compartir con ChatGPT o un profesor, pero eso es una decisión tuya: contienen datos personales y la app no envía nada.

## Informe de aprendizaje (Progreso → Informe, o Exportar → Informe)

Tres salidas: un **resumen de contexto** (texto corto para pegar al empezar una conversación con ChatGPT), un **Markdown** legible y un **JSON** estructurado (`polski-lab-report`, ver DATA_FORMAT §9). No es un backup y no se puede importar ni restaurar. Solo contiene datos reales; el nivel es el que la persona declara en Ajustes y la app no estima niveles. El texto del diario y las notas personales no se incluyen. Lo copiado o compartido sale del dispositivo únicamente por decisión de la persona; la app no envía nada.

### Cómo compartir un paquete de conocimientos con ChatGPT
1. **Hacia ChatGPT**: abre el informe, pulsa «Copiar resumen» y pégalo al inicio de una conversación nueva (revísalo antes). Así continúa tus clases usando lo que ya conoces y refuerza tus errores.
2. **Desde ChatGPT**: al terminar una clase, pega el prompt de [docs/prompt-chatgpt.md](docs/prompt-chatgpt.md) y pásale el JSON que devuelva a Importar → «Enviar a la bandeja».
