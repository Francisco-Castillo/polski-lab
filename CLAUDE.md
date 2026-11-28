# CLAUDE.md — Polski Lab

## 1. Información del proyecto

Polski Lab es una aplicación web progresiva (PWA) para complementar el aprendizaje personal del idioma polaco.

No pretende reemplazar aplicaciones como PolyChat ni plataformas de enseñanza tradicionales.

Su propósito es funcionar como un laboratorio personal de aprendizaje que permita:

- Consolidar conocimientos adquiridos.
- Practicar vocabulario y gramática.
- Construir frases.
- Detectar y reforzar errores frecuentes.
- Implementar repetición espaciada.
- Importar conocimientos desde ChatGPT, PolyChat y otras fuentes.
- Exportar y respaldar todos los conocimientos.
- Mantener la independencia de los datos respecto de la aplicación.

El usuario es hispanohablante nativo y actualmente tiene un nivel aproximado A1 inicial de polaco.

La interfaz debe estar completamente en español.

---

## 2. Principios fundamentales

Estas reglas tienen prioridad durante todo el desarrollo.

### Simplicidad

- Evitar sobreingeniería.
- No implementar funcionalidades innecesarias.
- No agregar dependencias sin justificación.
- Preferir soluciones sencillas y mantenibles.
- No crear abstracciones prematuras.

### Alcance controlado

- Trabajar únicamente sobre funcionalidades aprobadas.
- No ampliar el alcance por iniciativa propia.
- No modificar módulos ajenos a la tarea actual.
- Antes de realizar cambios importantes, presentar un plan.
- Esperar autorización cuando el cambio implique modificar decisiones arquitectónicas.

### Calidad

- Código legible.
- Responsabilidades bien separadas.
- Funciones pequeñas y reutilizables cuando tenga sentido.
- Nombres descriptivos.
- Evitar duplicación.
- Manejo adecuado de errores.
- Mantener compatibilidad entre versiones de datos.

### Comunicación

- Comunicarse en español.
- Explicar brevemente qué se va a modificar.
- Informar los archivos afectados.
- Explicar las decisiones técnicas importantes.
- Evitar explicaciones excesivamente extensas.
- No afirmar que una funcionalidad funciona sin haberla probado.

---

## 3. Stack tecnológico obligatorio

Utilizar exclusivamente:

- HTML5.
- CSS3.
- JavaScript Vanilla.
- IndexedDB.
- LocalStorage para preferencias simples.
- Web Speech API.
- Service Workers.
- Web App Manifest.

No introducir:

- React.
- Angular.
- Vue.
- TypeScript.
- Node.js como backend.
- Frameworks CSS.
- Bases de datos externas.
- APIs pagas.
- Servicios que requieran suscripciones.

Se permiten bibliotecas pequeñas cuando exista una necesidad técnica concreta y se justifique previamente.

La aplicación debe poder alojarse en GitHub Pages.

---

## 4. Arquitectura

Mantener una arquitectura modular, sencilla y desacoplada.

Separar las siguientes responsabilidades:

- Interfaz y presentación.
- Navegación.
- Gestión de contenidos.
- Persistencia.
- Importación.
- Exportación.
- Validación de datos.
- Sistema de ejercicios.
- Repetición espaciada.
- Estadísticas.
- Pronunciación.
- Configuración PWA.

No mezclar lógica de negocio con manipulación del DOM cuando pueda evitarse razonablemente.

La capa de persistencia debe abstraer el acceso a IndexedDB para evitar que los módulos dependan directamente de su implementación.

---

## 5. Gestión y propiedad de los datos

Esta es una de las prioridades más importantes del proyecto.

Los conocimientos pertenecen al usuario y no deben quedar ligados a Polski Lab.

### Reglas obligatorias

- Todos los datos deben almacenarse localmente.
- No enviar información a servidores externos.
- No depender de servicios de terceros.
- Permitir exportar todos los datos.
- Permitir restaurar completamente una copia de seguridad.
- No eliminar información sin autorización.
- No sobrescribir datos durante una importación sin informar al usuario.

### Identificación de contenidos

Cada elemento debe tener un identificador único y un origen identificable.

Orígenes admitidos:

- chatgpt
- polychat
- manual
- polskilab
- imported

### Formato estándar

JSON será el formato principal de intercambio.

El esquema debe tener versionado.

Cualquier modificación incompatible debe resolverse mediante una migración explícita.

Nunca modificar el formato de intercambio sin actualizar su documentación y los mecanismos de compatibilidad.

### Importación

Antes de importar:

1. Validar estructura.
2. Validar versión.
3. Detectar duplicados.
4. Detectar conflictos.
5. Mostrar vista previa.
6. Solicitar confirmación.

La importación debe evitar duplicaciones y preservar los datos existentes.

### Exportación

Debe ser posible exportar:

- Biblioteca completa.
- Vocabulario.
- Frases.
- Gramática.
- Verbos.
- Ejercicios.
- Errores.
- Historial de aprendizaje.
- Estadísticas.
- Configuración necesaria para restaurar los datos.

El backup completo debe permitir recuperar el estado de aprendizaje en otro dispositivo.

---

## 6. Reglas de aprendizaje

El sistema debe adaptarse al nivel del estudiante.

Nivel inicial: A1.

No introducir contenidos avanzados sin justificación.

### Características pedagógicas

- Priorizar conocimientos anteriores.
- Incorporar pocas palabras nuevas.
- Favorecer la construcción activa de frases.
- Reforzar errores frecuentes.
- Utilizar ejemplos cotidianos.
- Explicar la gramática de manera breve.
- Evitar ejercicios repetitivos sin valor pedagógico.

### Diacríticos polacos

El sistema debe reconocer:

ą, ć, ę, ł, ń, ó, ś, ź, ż.

El estudiante frecuentemente utiliza un teclado sin caracteres polacos.

Por lo tanto:

- Permitir respuestas sin diacríticos cuando corresponda.
- No penalizar automáticamente la ausencia de caracteres especiales.
- Mostrar la escritura correcta.
- No ignorar diferencias que puedan cambiar el significado.
- Mantener separada la validación ortográfica de la validación gramatical.

---

## 7. Diseño y experiencia de usuario

Mobile First.

El dispositivo principal de uso será un iPhone.

Requisitos:

- Diseño responsive.
- Navegación inferior.
- Interfaz minimalista.
- Modo claro y oscuro.
- Buena legibilidad.
- Botones cómodos para pantallas táctiles.
- Formularios sencillos.
- Feedback visual claro.
- Accesibilidad básica.

Evitar interfaces recargadas y exceso de información en pantalla.

La aplicación debe poder utilizarse cómodamente con una sola mano.

---

## 8. PWA y funcionamiento offline

La aplicación debe:

- Instalarse desde Safari en iPhone.
- Tener manifest válido.
- Tener iconos apropiados.
- Utilizar Service Worker.
- Cachear los recursos necesarios.
- Funcionar sin conexión después de la primera carga.
- Conservar los datos al actualizar la aplicación.

Las actualizaciones del Service Worker no deben provocar pérdida de información almacenada en IndexedDB.

---

## 9. Seguridad

- Validar todos los datos importados.
- No ejecutar contenido importado como código.
- Evitar inserciones inseguras en el DOM.
- Limitar tamaños de archivos.
- Manejar errores de almacenamiento.
- Evitar pérdida accidental de información.
- Proteger la integridad de las copias de seguridad.

---

## 10. Testing

Cada funcionalidad nueva debe probarse antes de considerarse terminada.

Priorizar pruebas de:

- Persistencia.
- Importación.
- Exportación.
- Detección de duplicados.
- Migraciones.
- Repetición espaciada.
- Validación de respuestas.
- Funcionamiento offline.

No introducir frameworks de testing pesados sin justificación.

Las pruebas deben poder ejecutarse sin servicios externos.

---

## 11. Documentación

Mantener actualizada la documentación:

- README.md: descripción y ejecución del proyecto.
- ARCHITECTURE.md: arquitectura y responsabilidades.
- DATA_FORMAT.md: formato JSON de intercambio.
- IMPORT_EXPORT.md: funcionamiento de importación y exportación.
- CHANGELOG.md: cambios relevantes.
- CLAUDE.md: instrucciones permanentes del proyecto.

No duplicar documentación innecesariamente.

---

## 12. Flujo de trabajo obligatorio

Antes de modificar código:

1. Analizar la tarea.
2. Identificar archivos involucrados.
3. Revisar la implementación existente.
4. Detectar dependencias.
5. Presentar un plan breve.
6. Esperar aprobación cuando corresponda.

Durante la implementación:

- Modificar solamente lo necesario.
- No refactorizar código ajeno a la tarea.
- No cambiar contratos existentes sin autorización.
- Mantener compatibilidad con los datos anteriores.

Después de implementar:

1. Ejecutar pruebas.
2. Revisar errores.
3. Verificar posibles regresiones.
4. Informar archivos modificados.
5. Resumir los cambios.
6. Informar limitaciones conocidas.

---

## 13. Reglas especiales

NUNCA:

- Eliminar datos de aprendizaje para simplificar una implementación.
- Sobrescribir una biblioteca durante una importación sin confirmación.
- Cambiar el esquema JSON silenciosamente.
- Incorporar APIs pagas.
- Agregar dependencias innecesarias.
- Implementar funcionalidades no solicitadas.
- Reemplazar una implementación funcional sin explicar el motivo.
- Modificar varias capas sin necesidad.
- Considerar terminada una tarea sin probarla.

---

## 14. Objetivo final

Polski Lab debe ser una herramienta personal, liviana, independiente y sostenible.

El usuario debe poder continuar utilizando y conservando sus conocimientos incluso si:

- Cambia de celular.
- Cambia de computadora.
- Deja de utilizar Polski Lab.
- Cambia de aplicación de aprendizaje.
- Deja de utilizar ChatGPT.
- Decide desarrollar una versión completamente diferente.

La información de aprendizaje siempre debe poder exportarse y recuperarse.

**Principio rector: la aplicación administra el aprendizaje, pero el conocimiento pertenece al usuario.**