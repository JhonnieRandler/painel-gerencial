// Confere os modelos de curva da apresentação (js/modelos.js) com um cronograma inventado. Uso: node ferramentas/testar_modelos.mjs
import assert from "node:assert/strict";
import { fonte, somar } from "../js/curvas.js";
import { PRONTOS, calcular, mudaram, naSemana, resolver } from "../js/modelos.js";
import { RECURSO_PESO, isoParaDia } from "../js/p6.js";

const campos = ["id", "nome", "eap", "critica"];
const cron = (eap, ativ) => ({ s0: isoParaDia("2026-12-06"), projeto: { dataDate: isoParaDia("2026-12-20") }, recursos: [[RECURSO_PESO]], campos, eap, ativ,
  // [atividade, recurso, 1ª semana, valores]: A e B previstas nas semanas 0 e 1; C na 0 e na 5
  q: { prev: [[0, 0, 0, 30, 30], [1, 0, 0, 10, 10], [2, 0, 0, 10, 0, 0, 0, 0, 10]], real: [[0, 0, 0, 15], [1, 0, 0, 10, 12]], tend: [] } });
const antes = cron({ "1": "Obra", "1,1": "Dragagem", "1,2": "Estacas" }, [["A", "Dragar", "1,1", 1], ["B", "Cravar", "1,2", 0], ["C", "Arrasar", "1,2", 1]]);
const F = fonte(antes), perto = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);
assert.ok(F.ref >= 1 && F.ref < 5);

const geral = calcular(F, { nome: "g", grupos: [], criticas: false });
perto(geral.acPrev, 0.9); perto(geral.acReal, 0.37);
assert.deepEqual(geral.desvios.map((d) => d.id), ["A", "C"]);               // B está adiantada: não é desvio
perto(geral.desvios.reduce((s, d) => s + d.desvio, 0) + 0.02, geral.acReal - geral.acPrev);
// percentuais do próprio recorte
const drag = { nome: "d", grupos: [["Obra", "Dragagem"]], criticas: false };
perto(calcular(F, drag).acPrev, 1); perto(calcular(F, drag).acReal, 0.25);
// só críticas: A e C; sem a marcação, a soma antiga não muda
perto(calcular(F, { nome: "c", grupos: [], criticas: true }).acPrev, 70 / 80);
perto(calcular(F, { nome: "c", grupos: [["obra", "ESTACAS"]], criticas: true }).acPrev, 0.5);
perto(somar(F, ["1,2"]).P, 40);

// EAP renumerada: a posição 1,1 agora é outra frente, e o modelo continua na Dragagem
const G = fonte(cron({ "1": "Obra", "1,1": "Estacas", "1,3": "Dragagem" }, [["A", "Dragar", "1,3", 1], ["B", "Cravar", "1,1", 0], ["C", "Arrasar", "1,1", 1]]));
assert.deepEqual(resolver(G, drag).paths, ["1,3"]); perto(calcular(G, drag).acReal, 0.25);
// grupo que mudou de nome: avisa em vez de calcular
const H = fonte(cron({ "1": "Obra", "1,1": "Dragagem Norte", "1,2": "Estacas" }, antes.ativ));
assert.match(calcular(H, drag).erro, /Dragagem/); assert.equal(calcular(H, drag).acReal, undefined);
// semana antiga: a mesma fonte vista na 1ª semana; avisa quando o acumulado difere do publicado na época
const V1 = naSemana(F, "2026-12-13"), n1 = calcular(V1, { nome: "g", grupos: [], criticas: false });
assert.equal(naSemana(F, "2026-12-20"), F); assert.equal(V1.ref, 0); perto(n1.acPrev, 0.5); perto(n1.acReal, 0.25);
const ret = (real) => ({ grupos: [{ path: "", nome: "Contrato", nivel: 0, acPrev: 0.5, acReal: real }] });
assert.deepEqual(mudaram(V1, ret(0.25)), []); assert.deepEqual(mudaram(V1, ret(0.2)), ["Contrato"]);
assert.equal(new Set(PRONTOS.map((m) => m.id)).size, PRONTOS.length);
console.log("ok");
