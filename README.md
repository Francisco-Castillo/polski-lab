# Polski Lab

Laboratorio personal para consolidar el aprendizaje del polaco. PWA en HTML, CSS y JavaScript vanilla; todos los datos viven en el dispositivo (IndexedDB) y se pueden exportar y restaurar. Reglas del proyecto: [CLAUDE.md](CLAUDE.md).

## Qué incluye
Biblioteca (vocabulario, frases, verbos, gramática, ejercicios, apuntes, situaciones) · bandeja de entrada · búsqueda global · historial de cambios · sesión de estudio de 10–15 min interrumpible · repetición espaciada · entrenador de errores con temas débiles y errores superados · dominio por elemento · transformar frases · diario en polaco (escritura guiada por temas, banco de verbos, diccionario contextual, corrector y comparación de entradas) · modo supervivencia · mapa de conocimientos · objetivos semanales · informe para ChatGPT · constructor de frases · pronunciación con velocidades y entrenamiento de sonidos · progreso · importación/exportación JSON, CSV y Markdown · backup y restauración · modo claro/oscuro · funciona sin conexión.

## Mi diario
Entrenador de escritura en polaco, todo local y sin APIs de pago:
- **Guía por temas** (8 temas con preguntas) y **3 niveles** de escritura que orientan sin bloquear.
- **Banco de verbos** (15 verbos A1 con presente) y **diccionario contextual** ES→PL: se insertan en el texto o se guardan en el vocabulario; nunca se traduce solo.
- **Corregir mi texto**: reglas locales o puente manual con ChatGPT (copiar el prompt y pegar la respuesta). Aceptas o rechazas cada sugerencia; el texto original no se modifica nunca.
- **Progreso**: palabras, verbos usados, palabras nuevas y comparación entre dos entradas.
- Los paquetes `docs/packs/verbos-diario-a1.json` y `expresiones-diario-a1.json` son borradores sin revisar (etiqueta `borrador-sin-revisar`); se importan por la bandeja de entrada. Formato: [DATA_FORMAT.md](DATA_FORMAT.md).

## Ejecutar
No hay build. Sirve la carpeta con cualquier servidor estático y abre la URL (el Service Worker requiere `localhost` o HTTPS):

```
python3 -m http.server 8000      # y abre http://localhost:8000
```

Publicar: subir el contenido a GitHub Pages (rama principal, carpeta raíz).
En iPhone: abrir en Safari → Compartir → *Añadir a pantalla de inicio*.

**Al modificar archivos de la app, incrementa `VERSION` en [sw.js](sw.js)** (y añade los archivos nuevos a `PRECACHE`).

## Pruebas
Sin dependencias ni servicios externos.

- **Navegador** (completo, con IndexedDB real): abre `http://localhost:8000/tests/`.
- **Node** (opcional, solo desarrollo): `node tests/run-node.mjs`. Node no trae IndexedDB, así que las pruebas de persistencia se omiten salvo que apuntes `FAKE_IDB` a un módulo `fake-indexeddb/auto` instalado fuera del proyecto.
- **Interfaz con DOM simulado** (opcional): `tests/ui-smoke.mjs` (ver el comentario del archivo para las variables `FAKE_IDB` y `JSDOM`).

## Documentación
[ARCHITECTURE.md](ARCHITECTURE.md) · [DATA_FORMAT.md](DATA_FORMAT.md) · [IMPORT_EXPORT.md](IMPORT_EXPORT.md) · [docs/prompt-chatgpt.md](docs/prompt-chatgpt.md) · [CHANGELOG.md](CHANGELOG.md)
