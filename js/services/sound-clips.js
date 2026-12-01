// Grabaciones propias de palabras con cada sonido polaco (archivos en audio/sonidos/, grabados por una hablante
// nativa). Son un recurso de la app, no datos del usuario: no se guardan en IndexedDB ni viajan en los backups.
// Cada clip es la palabra dicha tres veces seguidas. Un sonido sin clips usa solo la voz del dispositivo.
export const SOUND_CLIPS = {
  'ą': [['Mąka', 'harina', 'maka'], ['Łąka', 'pradera', 'laka'], ['Wąż', 'serpiente', 'waz']],
  'ć': [['Ćma', 'polilla', 'cma'], ['Ćwiczenie', 'ejercicio', 'cwiczenie'], ['Kochać', 'amar / querer', 'kochac']],
  'ę': [['Zęby', 'dientes', 'zeby'], ['Gęś', 'oca', 'ges'], ['Ręka', 'mano', 'reka']],
  'ł': [['Łóżko', 'cama', 'lozko'], ['Ładny', 'bonito / lindo', 'ladny'], ['Głowa', 'cabeza', 'glowa']],
  'ń': [['Koń', 'caballo', 'kon'], ['Bańka', 'burbuja', 'banka'], ['Państwo', 'país', 'panstwo']],
};

export const clipsFor = (sound) => (SOUND_CLIPS[sound] ?? []).map(([pl, es, file]) => ({ pl, es, url: clipUrl(file) }));
export const clipUrl = (file) => `audio/sonidos/${file}.m4a`;

// Se descarga el archivo completo y se reproduce desde un blob: Safari pide los medios por rangos y el Service Worker
// responde con el archivo entero, así que reproducir directamente desde la URL puede fallar sin conexión.
const blobs = new Map();
let current = null;
let ticket = 0; // cada reproducción o parada lo incrementa: una carga lenta no suena si ya se cambió de pantalla

/** Reproduce un clip (cortando el anterior). Lanza Error en español si no se puede cargar o reproducir. */
export async function playClip(url, { fetchFn = globalThis.fetch, AudioCtor = globalThis.Audio, onStart, onEnd } = {}) {
  if (!AudioCtor) throw new Error('Este navegador no puede reproducir audio.');
  stopClip();
  const mine = ticket;
  if (!blobs.has(url)) {
    const res = await fetchFn(url);
    if (!res.ok) throw new Error('No se pudo cargar la grabación.');
    blobs.set(url, URL.createObjectURL(await res.blob()));
  }
  if (mine !== ticket) return;
  const audio = new AudioCtor(blobs.get(url));
  current = audio;
  audio.onplay = () => onStart?.();
  audio.onended = audio.onerror = () => { if (current === audio) current = null; onEnd?.(); };
  try { await audio.play(); } catch { onEnd?.(); throw new Error('No se pudo reproducir la grabación.'); }
}

export function stopClip() {
  ticket += 1;
  if (!current) return;
  current.pause();
  current.onended?.();
  current = null;
}
