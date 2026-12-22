// Confere o calendário de semanas da obra (js/p6.js). Uso: node ferramentas/testar_semanas.mjs
import assert from "node:assert/strict";
import { semanaDe, limitesSemana, isoParaDia, diaParaISO, domingo } from "../js/p6.js";
const rot = (iso) => diaParaISO(semanaDe(isoParaDia(iso)));
// domingo a sábado até 21/11/2026
assert.equal(rot("2026-11-15"), "2026-11-15"); assert.equal(rot("2026-11-21"), "2026-11-15");
// 22/11 a 29/11: a semana de 8 dias
assert.equal(rot("2026-11-22"), "2026-11-22"); assert.equal(rot("2026-11-29"), "2026-11-22");
// de 30/11 em diante, segunda a domingo: o domingo do corte fecha a semana
assert.equal(rot("2026-11-30"), "2026-11-29"); assert.equal(rot("2026-12-06"), "2026-11-29"); assert.equal(rot("2026-12-07"), "2026-12-06");
// todo dia cai dentro dos limites da sua semana, e as semanas se emendam sem buraco nem sobra
for (let d = isoParaDia("2025-12-28"), ant = null; d < isoParaDia("2029-01-10"); d++) {
  const r = semanaDe(d), [a, b] = limitesSemana(r);
  assert.equal(domingo(r), r); assert.ok(d >= a && d <= b, diaParaISO(d));
  if (ant != null && r !== ant) { assert.equal(r - ant, 7); assert.equal(limitesSemana(ant)[1] + 1, a); }
  ant = r;
}
console.log("ok");
