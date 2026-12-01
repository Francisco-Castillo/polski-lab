// Pruebas de la actividad real (E4): conteo por día desde las sesiones, semana y mapa de 5 semanas.
import { test, assert, assertEqual } from './runner.js';
import { activityByDay, activityLevel, weekActivity, heatmap, activitySummary } from '../js/services/activity.js';

// Miércoles 2 de diciembre de 2026, 10:00 hora local.
const NOW = new Date(2026, 11, 2, 10, 0, 0);
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m, 0).toISOString();
const sess = (results, queue) => ({ id: 's', startedAt: results[0]?.at, queue: queue ?? results.map(() => ({ exercise: { kind: 'translate' } })), results });

test('actividad: niveles de intensidad', () => {
  assertEqual([0, 1, 4, 5, 9, 10, 19, 20, 99].map(activityLevel), [0, 1, 1, 2, 2, 3, 3, 4, 4]);
});

test('actividad: cuenta respuestas y aciertos por día; las tarjetas nuevas suman al total, no a las respuestas', () => {
  const s = sess([
    { index: 0, result: 'good', at: at(1, 9) }, { index: 1, result: 'again', at: at(1, 9, 1) },
    { index: 2, result: 'good', at: at(1, 9, 2) }, { index: 3, result: 'good', at: at(2, 8) },
  ], [{ exercise: { kind: 'translate' } }, { exercise: { kind: 'translate' } }, { exercise: { kind: 'learn' } }, { exercise: { kind: 'choice' } }]);
  const [d1, d2] = activityByDay([s], new Date(2026, 11, 1), new Date(2026, 11, 2));
  assertEqual([d1.date, d1.total, d1.answers, d1.correct, d1.sessions], ['2026-12-01', 3, 2, 1, 1]);
  assertEqual([d2.date, d2.total, d2.answers, d2.correct], ['2026-12-02', 1, 1, 1]);
  assert(d1.minutes >= 0);
});

test('actividad: una sesión que cruza dos días cuenta en ambos y sin actividad da ceros', () => {
  const s = sess([{ index: 0, result: 'good', at: at(1, 23, 59) }, { index: 1, result: 'good', at: new Date(2026, 11, 2, 0, 1).toISOString() }]);
  const days = activityByDay([s], new Date(2026, 11, 1), new Date(2026, 11, 3));
  assertEqual(days.map((d) => d.total), [1, 1, 0]);
  assertEqual(days.map((d) => d.sessions), [1, 1, 0]);
});

test('actividad: la semana va de lunes a domingo, marca hoy y los días futuros', () => {
  const w = weekActivity([sess([{ index: 0, result: 'good', at: at(1, 9) }])], NOW);
  assertEqual(w.map((d) => d.date), ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
  assertEqual(w.map((d) => d.isToday), [false, false, true, false, false, false, false]);
  assertEqual(w.map((d) => d.future), [false, false, false, true, true, true, true]);
  assertEqual(w[1].level, 1);
  const sum = activitySummary(w);
  assertEqual([sum.weekAnswers, sum.weekDays, sum.todayAnswers], [1, 1, 0]);
});

test('actividad: el mapa tiene 5 semanas de 7 días y los datos viejos no rompen nada', () => {
  const weeks = heatmap([sess([{ index: 0, result: 'good', at: at(1, 9) }]), { id: 'viejo', results: undefined }, { id: 'x', startedAt: 'x' }], NOW);
  assertEqual([weeks.length, ...weeks.map((w) => w.length)], [5, 7, 7, 7, 7, 7]);
  assertEqual(weeks[4][0].date, '2026-11-30');
  assertEqual(weeks[0][0].date, '2026-11-02');
  assertEqual(weeks.flat().filter((d) => d.total > 0).length, 1);
});

test('actividad: el cambio de hora no salta ni repite días', () => {
  // En Europa el cambio de marzo/octubre tiene días de 23 o 25 h; basta comprobar fechas únicas y consecutivas.
  for (const [a, b] of [[new Date(2026, 2, 25), new Date(2026, 3, 2)], [new Date(2026, 9, 22), new Date(2026, 10, 2)]]) {
    const days = activityByDay([], a, b).map((d) => d.date);
    assertEqual(new Set(days).size, days.length);
    assertEqual(days.length, Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000) + 1);
  }
});
