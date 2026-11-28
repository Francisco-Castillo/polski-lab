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

export const NO_VOICE_MESSAGE = 'No hay una voz polaca instalada en este dispositivo. En iPhone: Ajustes → Accesibilidad → '
  + 'Contenido hablado → Voces → Polaco, y descarga una voz.';
export const NO_SUPPORT_MESSAGE = 'Este navegador no admite síntesis de voz.';

/** Estado para mostrar en pantalla: { available, voice, message }. */
export async function speechStatus({ synth = defaultSynth(), preferredURI = null } = {}) {
  if (!synth) return { available: false, voice: null, message: NO_SUPPORT_MESSAGE };
  const voice = pickPolishVoice(await loadVoices(synth), preferredURI);
  return voice ? { available: true, voice, message: '' } : { available: false, voice: null, message: NO_VOICE_MESSAGE };
}

/** Reproduce un texto en polaco. Lanza Error con un mensaje en español si no se puede. */
export async function speak(text, { synth = defaultSynth(), Utterance = globalThis.SpeechSynthesisUtterance, preferredURI = null } = {}) {
  const status = await speechStatus({ synth, preferredURI });
  if (!status.available) throw new Error(status.message);
  synth.cancel();
  const u = new Utterance(text);
  u.lang = 'pl-PL';
  u.voice = status.voice;
  u.rate = 0.9;
  synth.speak(u);
}
