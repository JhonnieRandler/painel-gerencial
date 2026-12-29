/* Curvas do recorte da EAP (js/recorte.js): soma das séries das atividades do recorte, curva mensal no formato do
   Power BI ("Mês Fechado", com os valores em cada ponto) e a tabela LB/real/desvio das semanas.
   Fonte: o cronograma VIGENTE (última publicação), que tem as quantidades por atividade — semanais (q) e, do
   recurso de peso, mensais (qm, que dão os pontos "Mês Fechado" exatos do BI).
   Usadas pela aba Curvas (js/app.js) e pelo relatório A3. */
import { RECURSO_PESO, domingo, mesNum } from "./p6.js";
import { linhas } from "./graficos.js";
import { fP, fDataC, MES, aparar } from "./util.js";

const TIPOS = ["prev", "real", "tend"];
const rotMes = (n) => `${MES[n % 12]}/${String(Math.floor(n / 12)).slice(2)}`;

/** Prepara o cronograma: séries do recurso de peso por atividade e a árvore da EAP com o peso de cada nó. */
export function fonte(cron) {
  const iP = cron.recursos.findIndex((r) => r[0] === RECURSO_PESO), iE = cron.campos.indexOf("eap");
  const k = Math.round((domingo(cron.projeto.dataDate) - cron.s0) / 7);          // 1ª semana aberta
  const sem = { prev: [], real: [], tend: [] };
  let nSem = k + 1;
  for (const t of TIPOS) for (const l of cron.q[t]) if (l[1] === iP) { sem[t].push(l); nSem = Math.max(nSem, l[2] + l.length - 3); }
  let nMes = 0;
  if (cron.qm) for (const t of TIPOS) for (const l of cron.qm[t]) nMes = Math.max(nMes, l[1] + l.length - 2);

  const ativPath = cron.ativ.map((a) => a[iE] || "");
  const pesoAt = new Float64Array(cron.ativ.length);
  for (const l of sem.prev) for (let j = 3; j < l.length; j++) pesoAt[l[0]] += l[j];
  const nos = new Map();
  const no = (p) => {
    let n = nos.get(p);
    if (!n) nos.set(p, (n = { path: p, nome: p ? cron.eap[p] || p : "Contrato", nivel: p ? p.split(",").length : 0, filhos: [], peso: 0, direto: 0, pai: null }));
    return n;
  };
  no("");
  ativPath.forEach((p, ia) => {
    const w = pesoAt[ia]; if (!w) return;
    const partes = p ? p.split(",") : [];
    no(p).direto += w;
    for (let i = 0; i <= partes.length; i++) no(partes.slice(0, i).join(",")).peso += w;
  });
  for (const n of [...nos.values()]) if (n.path) { n.pai = n.path.split(",").slice(0, -1).join(","); no(n.pai).filhos.push(n.path); }
  const T = nos.get("").peso || 1;
  for (const n of [...nos.values()]) if (n.filhos.length && n.direto / T >= 1e-4) {
    const p = n.path + ",*";
    nos.set(p, { path: p, nome: "(Em branco)", nivel: n.nivel + 1, filhos: [], peso: n.direto, direto: n.direto, pai: n.path });
    n.filhos.push(p);
  }
  for (const n of nos.values()) n.filhos.sort((a, b) => a.localeCompare(b, "pt", { numeric: true }));
  return { s0: cron.s0, corte: cron.projeto.dataDate, projeto: cron.projeto, ref: k - 1, nSem, sem, qm: cron.qm || null, nMes,
    ativ: cron.ativ, C: Object.fromEntries(cron.campos.map((c, i) => [c, i])),
    mesBase: mesNum(cron.s0), ativPath, nos, total: nos.get("").peso };
}

/** Soma as séries das atividades do recorte. efetivos = chaves da EAP (vazio = contrato inteiro);
    soCriticas = só as do caminho crítico do cronograma vigente. */
export function somar(F, efetivos, soCriticas = false) {
  const set = new Set(efetivos || []), todos = !set.size || set.has("");
  const inclui = F.ativPath.map((p, ia) => {
    if (soCriticas && !F.ativ[ia][F.C.critica]) return false;
    if (todos || set.has(p + ",*")) return true;
    const partes = p ? p.split(",") : [];
    for (let i = 1; i <= partes.length; i++) if (set.has(partes.slice(0, i).join(","))) return true;
    return false;
  });
  const S = { sem: {}, mes: {}, inclui };
  for (const t of TIPOS) {
    const a = new Float64Array(F.nSem);
    for (const l of F.sem[t]) if (inclui[l[0]]) for (let j = 3; j < l.length; j++) a[l[2] + j - 3] += l[j];
    S.sem[t] = a;
    if (F.qm) { const m = new Float64Array(F.nMes); for (const l of F.qm[t]) if (inclui[l[0]]) for (let j = 2; j < l.length; j++) m[l[1] + j - 2] += l[j]; S.mes[t] = m; }
  }
  S.P = S.sem.prev.reduce((x, y) => x + y, 0);
  S.peso = S.P / F.total;
  return S;
}

const acum = (a, ate) => { let s = 0; for (let i = 0; i <= ate; i++) s += a[i] || 0; return s; };

/** Curva mensal acumulada ("Mês Fechado" do BI): LB em todos os meses; realizado só nos meses fechados;
    tendência do último mês fechado em diante (realizado + saldo replanejado depois do corte). */
export function serieMensal(F, S) {
  if (!F.qm) return null;
  const P = S.P || 1, mc = mesNum(F.corte) - F.mesBase;
  const fimMes = Date.UTC(1970, F.mesBase + mc + 1, 0) / 864e5;                     // último dia do mês do corte
  const ultF = F.corte >= fimMes ? mc : mc - 1;
  let n = F.nMes; while (n > 1 && !(S.mes.prev[n - 1] || S.mes.tend[n - 1])) n--;
  const lb = [], real = [], tend = [];
  let ap = 0, ar = 0, at = 0;
  for (let i = 0; i < n; i++) {
    ap += S.mes.prev[i] || 0; ar += S.mes.real[i] || 0; at += S.mes.tend[i] || 0;
    lb.push(ap / P); real.push(i <= ultF ? ar / P : null); tend.push(i >= ultF ? (ar + at) / P : null);
  }
  return { n, rot: Array.from({ length: n }, (_, i) => rotMes(F.mesBase + i)), lb, real, tend, ultF, ...posCorte(F.corte, mc) };
}

/* ======================================================================= HTML compartilhado (tela e A3) */
const cls = (v) => (v == null ? "" : v < -5e-5 ? "neg" : "pos");
/** Posição da data de corte no eixo mensal (cada ponto = fim do mês i): entre o fim do mês anterior e o do mês dela. */
export function posCorte(dia, iMes) {
  const d = new Date(dia * 864e5), dias = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  return { iCorte: iMes - 1 + d.getUTCDate() / dias, rotCorte: "corte " + fDataC(dia) };
}

/** Tabela LB / real / desvio das semanas em volta do corte. ws: [{fim (dia), lb, real, desv}] */
export function semanasHtml(ws) {
  return `<table class="tab-sem"><thead><tr><th></th>${ws.map((w) => `<th>${fDataC(w.fim)}<span class="ano">/${String(new Date(w.fim * 864e5).getUTCFullYear()).slice(2)}</span></th>`).join("")}</tr></thead><tbody>
    <tr><th>LB</th>${ws.map((w) => `<td>${fP(w.lb)}</td>`).join("")}</tr>
    <tr><th>Real</th>${ws.map((w) => `<td>${w.real == null ? "" : fP(w.real)}</td>`).join("")}</tr>
    <tr><th>Desvio</th>${ws.map((w) => `<td class="${cls(w.desv)}">${w.desv == null ? "" : fP(w.desv)}</td>`).join("")}</tr></tbody></table>`;
}

/** Desenha a curva mensal com os valores em cada ponto. cores: {prev, real, tend}. */
export function desenharMensal(cont, M, cores, { passoRot } = {}) {
  const W = cont.clientWidth || 900, passo = passoRot ?? (W / M.n >= 46 ? 1 : 2);
  const series = [
    { nome: "LB % acum.", cor: cores.prev, vals: aparar(M.lb) },
    { nome: "Real % acum.", cor: cores.real, vals: aparar(M.real) },
    { nome: "Tendência % acum.", cor: cores.tend, vals: aparar(M.tend), tracejado: true },
  ];
  const tk = Math.max(1, Math.ceil(M.n / Math.max(4, Math.floor(W / 52))));
  linhas(cont, { n: M.n, series, yMax: 1, fmtY: (v) => fP(v, v === 0 || v >= 0.9995 ? 0 : 2).replace(/^0%$/, "0%"),
    ticks: M.rot.map((rot, i) => ({ i, rot })).filter((_, i) => i % tk === 0), rotX: (i) => M.rot[i],
    rotulos: M.rot.map((_, i) => i).filter((i) => i % passo === 0 || i === M.ultF), marcaI: M.iCorte ?? M.ultF, marcaRot: M.rotCorte ?? "último mês fechado" });
  return series;
}
