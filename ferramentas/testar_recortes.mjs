// Confere o cronograma comum gerado do P6 contra o cronograma base que as Estacas usam hoje.
// Uso: node ferramentas/testar_recortes.mjs "C:\Projetos\Avanco\gerencial\BI" "C:\Projetos\Avanco\dados\cronograma_base_estacas.json"
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert";
import { identificar, montarCronograma } from "../js/p6.js";
import { cronogramaComum } from "../js/recortes.js";

const [pasta, arqBase] = process.argv.slice(2);
const arqs = {};
for (const f of readdirSync(pasta)) {
  if (!f.toLowerCase().endsWith(".csv")) continue;
  const texto = readFileSync(join(pasta, f), "utf8"), tipo = identificar(f, texto);
  if (tipo && !arqs[tipo]) arqs[tipo] = texto;
}
const C = cronogramaComum(montarCronograma(arqs));
const kb = Math.round(JSON.stringify(C).length / 1024);
console.log("dataRef", C.dataRef, "atividades", Object.keys(C.ativ).length, "KB", kb);
assert(kb < 900, "não cabe num documento do Firestore (1 MiB)");

// atividades das Estacas: todas presentes, linha de base igual à do cronograma base
const base = JSON.parse(readFileSync(arqBase, "utf8"));
let faltam = 0, difBl = 0, n = 0;
for (const g of base.grupos) for (const o of [g.execucao, g.arrasamento, ...(g.extras || []), ...(g.etapas || [])]) {
  if (!o?.id) continue; n++;
  const a = C.ativ[o.id];
  if (!a) { faltam++; continue; }
  if (o.bl_fim && o.bl_fim !== a[1]) difBl++;
}
console.log("atividades das Estacas", n, "faltando", faltam, "linha de base diferente", difBl);
assert.equal(faltam, 0);
assert.equal(difBl, 0);
console.log("ok");
