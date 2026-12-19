// Confere o motor de js/analise.js contra os resultados de referência do rev03 (Ferramenta_Analise_Cronograma/docs/03_validacao.md).
// Uso: node ferramentas/testar_analise.mjs CRONOGRAMA.xer BASELINE.xer GABARITO.json
// Os XER e o gabarito (datas e contagens do cronograma) são restritos: ficam em C:\Projetos\Avanco\gerencial, fora do repositório.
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
const g = process.argv[4] && JSON.parse(readFileSync(process.argv[4], "utf8"));
if (g && t.PROJECT[0].last_recalc_date.startsWith(g.recalculo)) {
  // DCMA sem os marcos (pedido do usuário em 21/12/2026); a ferramenta Python conta os marcos
  assert.equal(d.res.filter((r) => r.passa).length, g.passam);   // ponto 4 com meta da obra de 85% FS
  assert.deepEqual(d.res.map((r) => r.falhas).slice(0, 11), g.falhas);
  assert.equal(v.fimMotor, g.fim); assert.ok(v.ok >= 0.99);
  const dif = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
  assert.ok(dif(k.P[50], g.p50) <= 3 && dif(k.P[80], g.p80) <= 3, "P50/P80 fora de ±3 dias do gabarito");
  assert.equal(k.sens[0].cat, g.sensivel);
  assert.deepEqual(k.acel.map((a) => [a.so, a.todas]), g.aceleracao);
  console.log("OK: igual ao gabarito do rev03");
}
