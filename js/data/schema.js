// Constantes del formato de intercambio de Polski Lab.
// Documentación: DATA_FORMAT.md. Cualquier cambio aquí que altere el formato
// exige subir SCHEMA_VERSION, añadir una migración y actualizar la documentación.

export const FORMAT_NAME = 'polski-lab';
export const SCHEMA_VERSION = 2;

export const ITEM_TYPES = ['word', 'phrase', 'verb', 'grammar', 'exercise', 'note', 'situation'];
export const SOURCES = ['chatgpt', 'polychat', 'manual', 'polskilab', 'imported'];
export const STATUSES = ['pending', 'learning', 'learned'];
export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
export const EXPORT_KINDS = ['library', 'backup', 'partial'];

// Cómo se supo que algo es un error: contra una respuesta esperada documentada, por una regla simple
// verificable (diacrítico, errata, orden), clasificado por la persona o corregido por una fuente externa.
export const DETECTIONS = ['expected', 'rule', 'user', 'external'];
// Diario: nivel de escritura (1 básico, 2 intermedio, 3 expresivo). Orienta, no bloquea.
export const JOURNAL_LEVELS = [1, 2, 3];
export const CHANGE_REASONS = ['edit', 'replace', 'delete', 'restore'];

export const EXERCISE_KINDS = ['translate', 'build', 'order', 'fill'];
export const REVIEW_RESULTS = ['again', 'hard', 'good', 'easy'];
export const MISTAKE_CATEGORIES = [
  'vocabulario', 'conjugacion', 'genero', 'numero',
  'casos', 'orden', 'ortografia', 'comprension',
];
export const VERB_PERSONS = ['ja', 'ty', 'on_ona_ono', 'my', 'wy', 'oni_one'];
export const VERB_TENSES = ['present', 'past', 'future', 'imperative'];
export const VERB_ASPECTS = ['imperfective', 'perfective'];
// Pasado con género y número: una persona puede ser texto o un objeto con estas claves.
// Singular: m, f (y n solo en la 3.ª persona). Plural: virile (grupo con algún hombre) y nonvirile.
export const PAST_FORM_KEYS = {
  ja: ['m', 'f'], ty: ['m', 'f'], on_ona_ono: ['m', 'f', 'n'],
  my: ['virile', 'nonvirile'], wy: ['virile', 'nonvirile'], oni_one: ['virile', 'nonvirile'],
};

// Límites de seguridad (se aplican al importar).
export const LIMITS = {
  maxFileBytes: 5 * 1024 * 1024,
  maxItems: 5000,
  maxText: 5000,
  maxTags: 30,
  maxExamples: 50,
};
