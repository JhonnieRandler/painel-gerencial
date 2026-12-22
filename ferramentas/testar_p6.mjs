// Teste local do leitor do P6 e dos cálculos com os arquivos da pasta (fora do repositório).
// Uso: node ferramentas/testar_p6.mjs "C:\Projetos\Avanco\gerencial\BI"
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { identificar, montarCronograma, diaParaISO, RECURSO_PESO } from "../js/p6.js";
import { calcularRetrato } from "../js/calculos.js";

const pasta = process.argv[2];
const arqs = {};
for (const f of readdirSync(pasta)) {
  if (!f.toLowerCase().endsWith(".csv")) continue;
  const texto = readFileSync(join(pasta, f), "utf8");
  const tipo = identificar(f, texto);
  console.log(String(tipo).padEnd(12), f);
  if (tipo && !arqs[tipo] && !/^fQuantidades_Tendencia\.csv$/.test(f)) arqs[tipo] = texto;
}
console.time("montar");
const c = montarCronograma(arqs);
console.timeEnd("montar");
console.log("projeto", c.projeto, "s0", diaParaISO(c.s0), "ativ", c.ativ.length, "recursos", c.recursos.length);
for (const k of ["prev", "real", "tend"]) console.log(k, "linhas", c.q[k].length, "KB", Math.round(JSON.stringify(c.q[k]).length / 1024));
console.log("ativ KB", Math.round(JSON.stringify(c.ativ).length / 1024), "eap KB", Math.round(JSON.stringify(c.eap).length / 1024));
console.log("avisos", c.avisos);

// tendência antes do corte = realizado?
const iP = c.recursos.findIndex((r) => r[0] === RECURSO_PESO);
const k = Math.round((c.projeto.dataDate - c.s0) / 7);
const somaAte = (q, ate) => q.filter((l) => l[1] === iP).reduce((s, l) => s + l.slice(3).reduce((a, v, j) => a + (l[2] + j < ate ? v : 0), 0), 0);
console.log("corte semana idx", k, "real<corte", somaAte(c.q.real, k).toFixed(0), "tend<corte", somaAte(c.q.tend, k).toFixed(0), "prev<corte", somaAte(c.q.prev, k).toFixed(0));

const r = calcularRetrato(c);
const js = JSON.stringify(r);
console.log("retrato KB", Math.round(js.length / 1024));
console.log(JSON.stringify(r.kpis, null, 1));
console.log(r.grupos.filter((g) => g.nivel <= 2).map((g) => `${g.path.padEnd(6)} ${g.nome.slice(0, 40).padEnd(40)} peso ${(g.peso * 100).toFixed(2)}% prev ${(g.acPrev * 100).toFixed(2)} real ${(g.acReal * 100).toFixed(2)}`).join("\n"));
console.log("impacto", r.impacto.slice(0, 5));
console.log("marcos", r.marcos.slice(0, 5));

// o que tem de valer em qualquer semana
const total = (o) => Object.values(o).reduce((s, v) => s + v, 0);
const confere = (x, nome) => assert.ok(Math.abs(total(x.mensal.tend) / total(x.mensal.prev) - 1) < 0.001, `tendência não fecha em 100% (${nome})`);
confere(c, "com Project_EPS");
const { eps, ...semEps } = arqs, c2 = montarCronograma(semEps);
confere(c2, "sem Project_EPS"); assert.equal(c2.projeto.dataDate, c.projeto.dataDate, "data de corte sem Project_EPS");
assert.ok(r.kpis.realAcum >= 0 && r.kpis.realAcum <= 1.0001 && r.kpis.lbAcum <= 1.0001, "avanço fora de 0 a 100%");
console.log("ok");
