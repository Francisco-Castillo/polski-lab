// Pronunciación con Web Speech API (SpeechSynthesis). Requiere una voz polaca instalada.
const defaultSynth = () => globalThis.speechSynthesis ?? null;

export function pickPolishVoice(voices, preferredURI = null) {
  const polish = (voices ?? []).filter((v) => /^pl([-_]|$)/i.test(v.lang ?? ''));
  return polish.find((v) => v.voiceURI === preferredURI) ?? polish.find((v) => v.localService) ?? polish[0] ?? null;
}

/** Las voces cargan de forma asíncrona (sobre todo en Safari): espera "voiceschanged" con un tope. */
export function loadVoices(synth = defaultSynth(), timeoutMs = 1500) {
  return new Promise((resolve) => {
    if (!synth) return resolve([]);
    const now = synth.getVoices();
    if (now.length) return resolve(now);
    const done = () => { synth.removeEventListener?.('voiceschanged', done); resolve(synth.getVoices()); };
    synth.addEventListener?.('voiceschanged', done);
    setTimeout(done, timeoutMs);
  });
}

let active = null;

/** Comprobación inmediata (sin esperar): ¿hay ya una voz polaca cargada? Sirve para decidir si ofrecer dictados. */
export function polishVoiceReady(synth = defaultSynth()) {
  try { return Boolean(synth && pickPolishVoice(synth.getVoices())); } catch { return false; }
}

export const NO_VOICE_MESSAGE = 'No hay una voz polaca instalada en este dispositivo. En iPhone: Ajustes → Accesibilidad → '
  + 'Contenido hablado → Voces → Polaco, y descarga una voz.';
export const NO_SUPPORT_MESSAGE = 'Este navegador no admite síntesis de voz.';

/** Estado para mostrar en pantalla: { available, voice, message }. */
export async function speechStatus({ synth = defaultSynth(), preferredURI = null } = {}) {
  if (!synth) return { available: false, voice: null, message: NO_SUPPORT_MESSAGE };
  const voice = pickPolishVoice(await loadVoices(synth), preferredURI);
  return voice ? { available: true, voice, message: '' } : { available: false, voice: null, message: NO_VOICE_MESSAGE };
}

// Velocidades de reproducción. Solo se cambia `rate`: nunca `pitch` (el tono de la voz no se toca).
export const RATES = [0.5, 0.75, 1];
export const DEFAULT_RATE = 1;
export const normalizeRate = (v) => (RATES.includes(Number(v)) ? Number(v) : DEFAULT_RATE);

/**
 * Reproduce un texto en polaco con la voz del dispositivo. Lanza Error con un mensaje en español si
 * no se puede (sin soporte o sin voz polaca): nunca finge que reproduce. Cancela lo que sonaba antes.
 * `onStart` se llama al empezar a sonar y `onEnd` al terminar (o si la reproducción se interrumpe).
 */
export async function speak(text, { synth = defaultSynth(), Utterance = globalThis.SpeechSynthesisUtterance, preferredURI = null, rate = DEFAULT_RATE, onStart, onEnd } = {}) {
  // Safari/iOS solo deja reproducir si speak() se llama dentro del gesto del usuario: si las voces ya están
  // cargadas se elige la voz de forma síncrona (sin ningún await) y solo se espera cuando aún no hay voces.
  let voice = null;
  if (synth) {
    const ready = synth.getVoices();
    voice = ready.length ? pickPolishVoice(ready, preferredURI) : (await speechStatus({ synth, preferredURI })).voice;
  }
  if (!synth) throw new Error(NO_SUPPORT_MESSAGE);
  if (!voice) throw new Error(NO_VOICE_MESSAGE);
  synth.cancel();
  const u = new Utterance(text);
  u.lang = 'pl-PL';
  u.voice = voice;
  u.rate = normalizeRate(rate);
  if (onStart) u.onstart = onStart;
  if (onEnd) { u.onend = onEnd; u.onerror = onEnd; }
  active = u; // referencia viva: algunos navegadores recogen la locución y la cortan antes de terminar
  synth.speak(u);
}

/** Detiene la reproducción en curso (no hace nada si no hay síntesis). */
export function stopSpeaking({ synth = defaultSynth() } = {}) {
  synth?.cancel?.();
}

// Precarga las voces al arrancar para que el primer toque ya las encuentre listas.
if (defaultSynth()) loadVoices().catch(() => {});
