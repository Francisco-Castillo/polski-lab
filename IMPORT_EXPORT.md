# Importación y exportación

Código: [js/services/importer.js](js/services/importer.js), [js/services/exporter.js](js/services/exporter.js), [js/services/csv.js](js/services/csv.js). Formato: [DATA_FORMAT.md](DATA_FORMAT.md). Prompt para ChatGPT: [docs/prompt-chatgpt.md](docs/prompt-chatgpt.md).

## Importar (pantalla «Importar aprendizaje»)

Entrada: archivo `.json` / `.csv` o JSON pegado (límite 5 MB, 5000 elementos). El contenido se trata siempre como texto; nunca se ejecuta ni se inserta como HTML.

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
6. **Confirmar** y aplicar en **una sola transacción** (todo o nada). Después se muestra un informe.

Reglas de fusión:
- Sin `id`, se genera uno determinístico (`tipo-polaco-sin-acentos`): reimportar el mismo archivo no duplica.
- Sin `source`, se usa el del sobre o `imported`.
- **Reemplazar** conserva tu fecha de creación, tu estado de aprendizaje y tus notas si el archivo no los trae. El progreso de repaso no se toca.
- **Conservar ambos** guarda la versión importada con id `…-importado`.
- Repasos y errores existentes nunca se sobrescriben; solo se añaden los que faltan. Las sesiones sin terminar no se importan.
- Los ajustes del archivo no se aplican en modo fusión.

### Restaurar (reemplazar todo)
Modo explícito para recuperar un backup. Pide confirmación, **descarga antes un backup del estado actual** (si se cancela, no se restaura) y sustituye biblioteca, repasos, errores y sesiones; aplica los ajustes exportables (tema, nuevos por sesión).

### Integridad
Si el archivo trae `checksum` y no coincide, la importación se bloquea salvo que el usuario marque explícitamente que acepta el riesgo.

## Exportar (pantalla «Exportar»)

| Opción | Contenido |
|---|---|
| Backup completo | `backup`: elementos, repasos, errores, sesiones y ajustes |
| Biblioteca / Vocabulario / Frases / Gramática / Verbos / Ejercicios / Categoría | Solo `items` filtrados |
| Errores | `mistakes` (`items` vacío) |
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
