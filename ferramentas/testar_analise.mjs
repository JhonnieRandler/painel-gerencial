// Confere o motor de js/analise.js contra os resultados de referência do rev03 (Ferramenta_Analise_Cronograma/docs/03_validacao.md).
// Uso: node ferramentas/testar_analise.mjs CRONOGRAMA.xer BASELINE.xer   (os XER não vão para o repositório)
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import * as M from "../js/analise.js";
const ler = (p) => M.lerXer(new TextDecoder("windows-1252").decode(readFileSync(p)));
const t = ler(process.argv[2]), bl = ler(process.argv[3]);
const d = M.dcma(t, bl);
console.table(d.res.map((r) => ({ n: r.n, nome: r.nome, falhas: r.falhas, base: r.base, passa: r.passa })));
const R = M.montarRede(t), v = M.verificar(R);
console.log("motor:", v.fimMotor, "P6:", v.fimP6, "ok:", v.ok.toFixed(4), "máx:", v.max.toFixed(1));
const k = M.risco(R, t, M.CONFIG_PADRAO);
console.log("P:", k.P, "chance:", k.probPrazo, "sens:", k.sens[0], "acel:", k.acel);
if (t.PROJECT[0].last_recalc_date.startsWith("2026-12-13")) {   // gabarito do rev03
  assert.equal(d.res.filter((r) => r.passa).length, 7);
  assert.deepEqual(d.res.map((r) => r.falhas).slice(0, 11), [9, 0, 67, 936, 0, 614, 1546, 11, 0, 2, 297]);
  assert.equal(v.fimMotor, "2028-06-23"); assert.ok(v.ok >= 0.99);
  const dif = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
  assert.ok(dif(k.P[50], "2028-07-20") <= 3 && dif(k.P[80], "2028-08-03") <= 3, "P50/P80 fora de ±3 dias do gabarito");
  assert.equal(k.sens[0].cat, "Fundação / Laje estaqueada");
  assert.deepEqual(k.acel.map((a) => [a.so, a.todas]), [["2028-06-06", "2028-05-31"], ["2028-05-28", "2028-05-04"], ["2028-05-15", "2028-04-28"], ["2028-05-09", "2028-04-28"]]);
  console.log("OK: igual ao gabarito do rev03");
}
