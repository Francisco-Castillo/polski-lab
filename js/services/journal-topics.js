// Escritura guiada del diario: temas con preguntas, niveles de escritura y ayudas de nivel.
// Sin DOM ni almacenamiento. Los textos son contenido pedagógico estático (A1-A2): las preguntas
// se dirigen a un estudiante masculino (-łeś) y están en borrador hasta que la persona las revise.
import { normalizeLoose } from './text.js';
import { countSentences } from './journal.js';

const q = (pl, es) => ({ pl, es });

export const TOPICS = [
  { id: 'moj-dzien', pl: 'Mój dzień', es: 'Mi día', questions: [
    q('Co dzisiaj robiłeś?', '¿Qué hiciste hoy?'),
    q('Co jadłeś?', '¿Qué comiste?'),
    q('Co piłeś?', '¿Qué bebiste?'),
    q('Gdzie byłeś?', '¿Dónde estuviste?'),
    q('Jak się czujesz?', '¿Cómo te sentís?'),
    q('Co chcesz robić jutro?', '¿Qué querés hacer mañana?'),
  ] },
  { id: 'moje-uczucia', pl: 'Moje uczucia', es: 'Mis sentimientos', questions: [
    q('Jak się dzisiaj czujesz?', '¿Cómo te sentís hoy?'),
    q('Dlaczego tak się czujesz?', '¿Por qué te sentís así?'),
    q('Czy jesteś zmęczony?', '¿Estás cansado?'),
    q('Co sprawia, że jesteś szczęśliwy?', '¿Qué te hace feliz?'),
    q('Co lubisz robić, kiedy jesteś smutny?', '¿Qué te gusta hacer cuando estás triste?'),
  ] },
  { id: 'moja-rodzina', pl: 'Moja rodzina', es: 'Mi familia', questions: [
    q('Kto jest w twojej rodzinie?', '¿Quién está en tu familia?'),
    q('Czy masz rodzeństwo?', '¿Tenés hermanos?'),
    q('Z kim mieszkasz?', '¿Con quién vivís?'),
    q('Gdzie mieszka twoja rodzina?', '¿Dónde vive tu familia?'),
    q('Co lubisz robić z rodziną?', '¿Qué te gusta hacer con tu familia?'),
  ] },
  { id: 'moje-hobby', pl: 'Moje hobby', es: 'Mis pasatiempos', questions: [
    q('Co lubisz robić w wolnym czasie?', '¿Qué te gusta hacer en tu tiempo libre?'),
    q('Jak często to robisz?', '¿Con qué frecuencia lo hacés?'),
    q('Gdzie to robisz?', '¿Dónde lo hacés?'),
    q('Jaką muzykę lubisz?', '¿Qué música te gusta?'),
    q('Co chcesz robić w weekend?', '¿Qué querés hacer el fin de semana?'),
  ] },
  { id: 'jedzenie', pl: 'Jedzenie', es: 'Comida', questions: [
    q('Co lubisz jeść?', '¿Qué te gusta comer?'),
    q('Co jesz na śniadanie?', '¿Qué comés en el desayuno?'),
    q('Co jesz na obiad?', '¿Qué comés en el almuerzo?'),
    q('Co lubisz pić?', '¿Qué te gusta beber?'),
    q('Czego nie lubisz jeść?', '¿Qué no te gusta comer?'),
  ] },
  { id: 'pogoda', pl: 'Pogoda', es: 'El clima', questions: [
    q('Jaka jest dzisiaj pogoda?', '¿Cómo está el clima hoy?'),
    q('Czy jest ciepło czy zimno?', '¿Hace calor o frío?'),
    q('Czy dzisiaj pada deszcz?', '¿Hoy llueve?'),
    q('Jaką pogodę lubisz?', '¿Qué clima te gusta?'),
    q('Jaka będzie pogoda jutro?', '¿Cómo estará el clima mañana?'),
  ] },
  { id: 'moje-plany', pl: 'Moje plany', es: 'Mis planes', questions: [
    q('Co chcesz robić jutro?', '¿Qué querés hacer mañana?'),
    q('Co chcesz robić w weekend?', '¿Qué querés hacer el fin de semana?'),
    q('Dokąd chcesz pojechać?', '¿A dónde querés viajar?'),
    q('Czego chcesz się nauczyć?', '¿Qué querés aprender?'),
    q('Z kim chcesz się spotkać?', '¿Con quién querés encontrarte?'),
  ] },
  { id: 'moje-wspomnienia', pl: 'Moje wspomnienia', es: 'Mis recuerdos', questions: [
    q('Gdzie byłeś wczoraj?', '¿Dónde estuviste ayer?'),
    q('Co robiłeś w zeszły weekend?', '¿Qué hiciste el fin de semana pasado?'),
    q('Gdzie mieszkałeś, kiedy byłeś dzieckiem?', '¿Dónde vivías cuando eras niño?'),
    q('Co lubiłeś robić jako dziecko?', '¿Qué te gustaba hacer de niño?'),
    q('Jakie jest twoje ulubione wspomnienie?', '¿Cuál es tu recuerdo favorito?'),
  ] },
];

export const topicById = (id) => TOPICS.find((t) => t.id === id) ?? null;

/** Título legible de un tema guardado; un id desconocido (de otra versión) se muestra tal cual. */
export const topicTitle = (id) => topicById(id)?.pl ?? id;

// Ayudas por nivel: `helpers` son fragmentos que se insertan al tocarlos (pl, es y un ejemplo ya
// verificado). El nivel orienta: nunca bloquea ni valida el texto.
export const WRITING_LEVELS = [
  { level: 1, label: 'Básico', goal: 'Frases cortas, en presente, una idea por frase.', helpers: [] },
  { level: 2, label: 'Intermedio', goal: 'Une ideas y añade detalles con conectores.', helpers: [
    { pl: 'i', es: 'y', example: 'Jem chleb i piję herbatę.', exampleEs: 'Como pan y bebo té.' },
    { pl: 'ale', es: 'pero', example: 'Lubię kawę, ale nie lubię herbaty.', exampleEs: 'Me gusta el café, pero no me gusta el té.' },
    { pl: 'ponieważ', es: 'porque', example: 'Jestem w domu, ponieważ pada deszcz.', exampleEs: 'Estoy en casa porque llueve.' },
    { pl: 'potem', es: 'después', example: 'Pracuję, a potem jem obiad.', exampleEs: 'Trabajo y después almuerzo.' },
    { pl: 'również', es: 'también', example: 'Lubię kawę. Lubię również herbatę.', exampleEs: 'Me gusta el café. También me gusta el té.' },
  ] },
  { level: 3, label: 'Expresivo', goal: 'Cuenta opiniones, sentimientos, experiencias y motivos.', helpers: [
    { pl: 'Myślę, że', es: 'Creo que', example: 'Myślę, że to jest dobre.', exampleEs: 'Creo que esto es bueno.' },
    { pl: 'Czuję się', es: 'Me siento', example: 'Czuję się dobrze.', exampleEs: 'Me siento bien.' },
    { pl: 'Najbardziej lubię', es: 'Lo que más me gusta', example: 'Najbardziej lubię kawę.', exampleEs: 'Lo que más me gusta es el café.' },
    { pl: 'Wolę', es: 'Prefiero', example: 'Wolę herbatę.', exampleEs: 'Prefiero el té.' },
    { pl: 'ponieważ', es: 'porque', example: 'Lubię to, ponieważ jest ciepło.', exampleEs: 'Me gusta, porque hace calor.' },
  ] },
];

export const levelInfo = (level) => WRITING_LEVELS.find((l) => l.level === level) ?? WRITING_LEVELS[0];

const wordsOf = (text) => (String(text ?? '').match(/\p{L}+/gu) ?? []).map(normalizeLoose);

/** Conectores del nivel 2 que ya aparecen en el texto (sin diferenciar diacríticos). */
export function usedConnectors(text) {
  const words = new Set(wordsOf(text));
  return levelInfo(2).helpers.map((x) => x.pl).filter((c) => words.has(normalizeLoose(c)));
}

const EXPRESSIVE_WORDS = ['myślę', 'czuję', 'wolę', 'bo', 'ponieważ', 'najbardziej'].map(normalizeLoose);

/** Palabras de opinión, sentimiento o motivo (nivel 3) presentes en el texto. */
export function usedExpressive(text) {
  const words = new Set(wordsOf(text));
  return EXPRESSIVE_WORDS.filter((w) => words.has(w));
}

/**
 * Empujón del nivel: una frase breve que orienta cómo ampliar el texto. No es una valoración y
 * nunca sugiere estructuras de otro nivel salvo, como mucho, el paso siguiente.
 */
export function levelNudge(level, text) {
  const sentences = countSentences(text);
  if (level === 2) {
    const used = usedConnectors(text);
    if (!String(text ?? '').trim()) return 'Cuando tengas dos frases, únelas con i, ale o ponieważ.';
    if (!used.length) return 'Prueba a unir dos ideas con i, ale o ponieważ.';
    return `Conectores usados: ${used.join(', ')}. ¿Puedes añadir un detalle más?`;
  }
  if (level === 3) {
    if (!String(text ?? '').trim()) return 'Cuenta qué piensas o por qué: Myślę, że… / …, ponieważ…';
    if (!usedExpressive(text).length) return 'Añade una opinión o un motivo: Myślę, że… / …, ponieważ…';
    return 'Ya expresas una opinión o un motivo. Si quieres, suma un recuerdo o un plan.';
  }
  if (!String(text ?? '').trim()) return 'Una idea por frase, con verbos que ya conoces.';
  if (sentences >= 3) return 'Buen ritmo. Cuando quieras, prueba el nivel 2: une dos frases con i o ale.';
  return 'Frases cortas y claras: una idea por frase.';
}

/** Inserta `insert` en `text` entre `start` y `end` (cursor o selección), con espacios sensatos. */
export function insertAt(text, start, end, insert) {
  const t = String(text ?? '');
  const s = Math.max(0, Math.min(start ?? t.length, t.length));
  const e = Math.max(s, Math.min(end ?? s, t.length));
  const before = t.slice(0, s);
  const after = t.slice(e);
  const lead = before && !/\s$/.test(before) ? ' ' : '';
  const trail = after && !/^[\s.,;:!?]/.test(after) ? ' ' : '';
  const value = `${before}${lead}${insert}${trail}${after}`;
  return { value, cursor: before.length + lead.length + String(insert).length };
}

/** Respuestas con contenido (se guardan en la entrada: pregunta en polaco, traducción y respuesta). */
export function cleanAnswers(topic, answers) {
  if (!topic) return [];
  return topic.questions
    .map((qn, i) => ({ q: qn.pl, qEs: qn.es, a: String(answers?.[i] ?? '').trim() }))
    .filter((x) => x.a);
}

/** Añade una respuesta al final del texto, en su propia línea. No toca lo ya escrito. */
export function appendAnswer(text, answer) {
  const a = String(answer ?? '').trim();
  if (!a) return String(text ?? '');
  const t = String(text ?? '').replace(/\s+$/, '');
  return t ? `${t}\n${a}` : a;
}
