/* Página Curvas: curva de avanço do recorte escolhido no cabeçalho (js/recorte.js), no formato do Power BI —
   pontos mensais com os valores, quadro da semana e a tabela LB/real/desvio das semanas em volta do corte.
   Fonte: o cronograma VIGENTE (última publicação), que tem as quantidades por atividade — semanais (q) e, do
   recurso de peso, mensais (qm, que dão os pontos "Mês Fechado" exatos do BI).
   As funções de cálculo (fonte, somar, indicadores, serieMensal, tabelaSemanas) servem também ao relatório A3. */
import { RECURSO_PESO, limitesSemana, domingo, mesNum } from "./p6.js";
import { linhas, legenda } from "./graficos.js";
import { fonteAtual, garantirFonte, efetivos, nomeRecorte } from "./recorte.js";
import { $, esc, fP, fData, fDataC, MES, COR } from "./util.js";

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
  for (const n of [...nos.values()]) if (n.filhos.length && n.direto > 0) {
    const p = n.path + ",*";
    nos.set(p, { path: p, nome: "(Em branco)", nivel: n.nivel + 1, filhos: [], peso: n.direto, direto: n.direto, pai: n.path });
    n.filhos.push(p);
  }
  for (const n of nos.values()) n.filhos.sort((a, b) => a.localeCompare(b, "pt", { numeric: true }));
  return { s0: cron.s0, corte: cron.projeto.dataDate, projeto: cron.projeto, ref: k - 1, nSem, sem, qm: cron.qm || null, nMes,
    ativ: cron.ativ, C: Object.fromEntries(cron.campos.map((c, i) => [c, i])),
    mesBase: mesNum(cron.s0), ativPath, nos, total: nos.get("").peso };
}

/** Soma as séries das atividades do recorte. efetivos = chaves da EAP (vazio = contrato inteiro). */
export function somar(F, efetivos) {
  const set = new Set(efetivos || []), todos = !set.size || set.has("");
  const inclui = F.ativPath.map((p) => {
    if (todos || set.has(p + ",*")) return true;
    const partes = p ? p.split(",") : [];
    for (let i = 1; i <= partes.length; i++) if (set.has(partes.slice(0, i).join(","))) return true;
    return false;
  });
  const S = { sem: {}, mes: {} };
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

/** Quadro "Percentual de avanço semanal" do recorte (frações do próprio recorte). */
export function indicadores(F, S) {
  const r = F.ref, P = S.P || 1;
  const o = { semPrev: (S.sem.prev[r] || 0) / P, semReal: (S.sem.real[r] || 0) / P, acPrev: acum(S.sem.prev, r) / P, acReal: acum(S.sem.real, r) / P };
  o.semDesv = o.semReal - o.semPrev; o.acDesv = o.acReal - o.acPrev;
  return o;
}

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
  return { n, rot: Array.from({ length: n }, (_, i) => rotMes(F.mesBase + i)), lb, real, tend, ultF };
}

/** Tabela das semanas em volta do corte (como a do BI): 2 fechadas + 2 à frente; LB, realizado e desvio. */
export function tabelaSemanas(F, S, antes = 2, depois = 2) {
  const P = S.P || 1, out = [];
  for (let i = F.ref - antes + 1; i <= F.ref + depois; i++) {
    if (i < 0 || i >= F.nSem) continue;
    const fim = limitesSemana(F.s0 + 7 * i)[1], lb = (S.sem.prev[i] || 0) / P, re = i <= F.ref ? (S.sem.real[i] || 0) / P : null;
    out.push({ i, fim, lb, real: re, desv: re == null ? null : re - lb });
  }
  return out;
}

/* ======================================================================= HTML compartilhado (tela e A3) */
const cls = (v) => (v == null ? "" : v < -5e-5 ? "neg" : "pos");
export function quadroHtml(titulo, k) {
  const l = (r, v, c = "") => `<tr class="${c}"><td>${r}</td><td class="num">${fP(v)}</td></tr>`;
  return `<table class="quadro-av"><thead><tr><th colspan="2">${esc(titulo)}</th></tr></thead><tbody>
    ${l("Previsto na semana anterior", k.semPrev)}${l("Realizado na semana anterior", k.semReal)}${l("Desvio semanal", k.semDesv, "desv " + cls(k.semDesv))}
    ${l("Previsto acumulado", k.acPrev)}${l("Realizado acumulado", k.acReal)}${l("Desvio acumulado", k.acDesv, "desv " + cls(k.acDesv))}</tbody></table>`;
}
export function semanasHtml(ws) {
  return `<table class="tab-sem"><thead><tr><th></th>${ws.map((w) => `<th>${fDataC(w.fim)}/${String(new Date(w.fim * 864e5).getUTCFullYear()).slice(2)}</th>`).join("")}</tr></thead><tbody>
    <tr><th>LB</th>${ws.map((w) => `<td>${fP(w.lb)}</td>`).join("")}</tr>
    <tr><th>Real</th>${ws.map((w) => `<td>${w.real == null ? "" : fP(w.real)}</td>`).join("")}</tr>
    <tr><th>Desvio</th>${ws.map((w) => `<td class="${cls(w.desv)}">${w.desv == null ? "" : fP(w.desv)}</td>`).join("")}</tr></tbody></table>`;
}

/** Desenha a curva mensal com os valores em cada ponto. cores: {prev, real, tend}. */
export function desenharMensal(cont, M, cores, { passoRot } = {}) {
  const W = cont.clientWidth || 900, passo = passoRot ?? (W / M.n >= 46 ? 1 : 2);
  const series = [
    { nome: "LB % acum.", cor: cores.prev, vals: M.lb },
    { nome: "Real % acum.", cor: cores.real, vals: M.real },
    { nome: "Tendência % acum.", cor: cores.tend, vals: M.tend, tracejado: true },
  ];
  const tk = Math.max(1, Math.ceil(M.n / Math.max(4, Math.floor(W / 52))));
  linhas(cont, { n: M.n, series, yMax: 1, fmtY: (v) => fP(v, v === 0 || v >= 0.9995 ? 0 : 2).replace(/^0%$/, "0%"),
    ticks: M.rot.map((rot, i) => ({ i, rot })).filter((_, i) => i % tk === 0), rotX: (i) => M.rot[i],
    rotulos: M.rot.map((_, i) => i).filter((i) => i % passo === 0 || i === M.ultF), marcaI: M.ultF, marcaRot: "último mês fechado" });
  return series;
}

/* ======================================================================= página */
const E = { modo: "mes", corteSel: null };

export function desenharCurvas() {
  const F = fonteAtual(); if (!F || !$("#tab-curvas").classList.contains("on")) return;
  const ef = efetivos(), S = somar(F, ef), nome = nomeRecorte(), c = COR();
  $("#cvVazio").hidden = true; $("#cvConteudo").hidden = false;
  $("#cvFonte").textContent = `Cronograma vigente: ${F.projeto.nome} · corte ${fData(F.corte)}`;
  $("#cvAvisoSemana").hidden = !E.corteSel || E.corteSel === new Date(F.corte * 864e5).toISOString().slice(0, 10);
  $("#cvTitulo").textContent = `Curva de avanço — ${nome}`;
  $("#cvPeso").textContent = ef.length ? `peso ${fP(S.peso)} do contrato` : "";
  $("#cvQuadro").innerHTML = quadroHtml(`Percentual de avanço semanal – ${nome}`, indicadores(F, S));
  $("#cvSemanas").innerHTML = semanasHtml(tabelaSemanas(F, S));
  document.querySelectorAll("#cvModo button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.m === E.modo));
  const M = E.modo === "mes" ? serieMensal(F, S) : null;
  $("#cvAvisoMes").hidden = !(E.modo === "mes" && !M);
  if (M) legenda($("#cvLeg"), desenharMensal($("#cvCurva"), M, c));
  else {
    const P = S.P || 1, ref = F.ref, n = F.nSem;
    let nUlt = n; while (nUlt > 1 && !(S.sem.prev[nUlt - 1] || S.sem.tend[nUlt - 1])) nUlt--;
    const acum = (fn, de, ate) => { let s = 0; return Array.from({ length: n }, (_, i) => { s += fn(i) || 0; return i < de || i > ate ? null : s / P; }); };
    const series = [
      { nome: "LB % acum.", cor: c.prev, vals: acum((i) => S.sem.prev[i], 0, nUlt) },
      { nome: "Real % acum.", cor: c.real, vals: acum((i) => S.sem.real[i], 0, ref) },
      { nome: "Tendência % acum.", cor: c.tend, vals: acum((i) => (i <= ref ? S.sem.real[i] : S.sem.tend[i]), ref, nUlt), tracejado: true },
    ];
    legenda($("#cvLeg"), series);
    const W = $("#cvCurva").clientWidth || 900, meses = [];
    for (let i = 0; i < n; i++) { const d = new Date(limitesSemana(F.s0 + 7 * i)[0] * 864e5); if (d.getUTCDate() <= 7) meses.push(i); }
    const passo = Math.max(1, Math.ceil(meses.length / Math.max(4, Math.floor(W / 70))));
    linhas($("#cvCurva"), { n, series, yMax: 1, fmtY: (v) => fP(v, v >= 0.995 || v === 0 ? 0 : 1),
      ticks: meses.filter((_, j) => j % passo === 0).map((i) => ({ i, rot: rotMes(mesNum(limitesSemana(F.s0 + 7 * i)[1])) })),
      rotX: (i) => { const [a, b] = limitesSemana(F.s0 + 7 * i); return `S${i + 1} · ${fDataC(a)} a ${fData(b)}`; }, marcaI: ref, marcaRot: `S${ref + 1}` });
  }
}

let ligado = false;
/** Abre a página Curvas (sempre do cronograma vigente). corteSel: ISO da semana escolhida no topo. */
export async function abrirCurvas(corteSel) {
  E.corteSel = corteSel;
  if (!ligado) {
    ligado = true;
    document.querySelectorAll("#cvModo button").forEach((b) => (b.onclick = () => { E.modo = b.dataset.m; desenharCurvas(); }));
    let t; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(desenharCurvas, 120); }).observe($("#cvCurva"));
    addEventListener("tema", desenharCurvas);
  }
  if (!fonteAtual()) { $("#cvCarregando").hidden = false; await garantirFonte(); $("#cvCarregando").hidden = true; }
  if (!fonteAtual()) { $("#cvVazio").hidden = false; $("#cvConteudo").hidden = true; return; }
  desenharCurvas();
}
