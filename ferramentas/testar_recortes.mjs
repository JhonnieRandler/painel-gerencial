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
// curvas diárias: todas as atividades das Estacas têm previsto e tendência, e a tendência fecha no total
const semCurva = [...new Set(base.grupos.flatMap((g) => [g.execucao, g.arrasamento, ...(g.extras || []), ...(g.etapas || [])]).filter(Boolean).map((o) => o.id))]
  .filter((id) => !C.cp?.[id] || !C.ct?.[id]);
console.log("curvas: previsto", Object.keys(C.cp || {}).length, "tendência", Object.keys(C.ct || {}).length, "estacas sem curva", semCurva.length);
assert.equal(semCurva.length, 0);
const frac = (c, iso) => { const d0 = Date.parse(c[0]) / 864e5, d = Date.parse(iso) / 864e5; let a = 0, t = 0;
  for (let i = 1; i < c.length; i++) { t += c[i]; if (d0 + i - 1 <= d) a += c[i]; } return t ? a / t : 0; };
const a1240 = C.ct.A1240;
console.log("A1240 tendência em 13/12:", (frac(a1240, "2026-12-13") * 100).toFixed(1) + "%", "· previsto em 20/10:", (frac(C.cp.A1240, "2026-10-20") * 100).toFixed(1) + "%");
assert(Math.abs(frac(C.cp.A1240, "2026-10-20") - 1) < 1e-9 && frac(C.cp.A1240, "2026-10-13") === 0);
assert.equal(difBl, 0);
console.log("ok");
