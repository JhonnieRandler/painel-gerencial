/* Análise do cronograma a partir do XER do P6: DCMA 14 pontos, verificação do motor CPM e risco de prazo
   (Monte Carlo). Porte da "Ferramenta_Analise_Cronograma" (Python, pasta gerencial): a metodologia está em
   docs/01_metodologia.md de lá e os resultados de referência do rev03 em docs/03_validacao.md.
   Este arquivo é também o Web Worker (ver o fim): o cálculo roda fora da tela e o XER não sai do navegador. */

/* ============================================================== leitura do XER */
const USADAS = new Set(["PROJECT", "TASK", "TASKPRED", "TASKRSRC", "CALENDAR", "PROJWBS", "SCHEDOPTIONS"]);

/** Texto do XER -> {tabela: [linhas como objetos]} (só as tabelas usadas; colunas como texto). */
export function lerXer(texto) {
  const t = {}; let atual = null, cols = null;
  for (const linha of texto.split(/\r?\n/)) {
    const tab = linha.indexOf("\t"), tipo = tab < 0 ? linha : linha.slice(0, tab);
    if (tipo === "%T") { atual = linha.slice(tab + 1).trim(); cols = null; if (USADAS.has(atual)) t[atual] = []; }
    else if (tipo === "%F") cols = linha.split("\t").slice(1);
    else if (tipo === "%R" && t[atual]) {
      const p = linha.split("\t"), o = {};
      for (let i = 0; i < cols.length; i++) o[cols[i]] = p[i + 1] ?? "";
      t[atual].push(o);
    }
  }
  if (!t.TASK?.length) throw new Error("O arquivo não parece um XER do P6 (sem a tabela TASK)");
  for (const k of USADAS) t[k] ||= [];
  return t;
}
const num = (s) => { const v = parseFloat(String(s ?? "").replace(",", ".")); return Number.isFinite(v) ? v : 0; };

/** task_id -> nomes da EAP, do nível 1 até o nó da atividade. */
export function caminhoEap(t) {
  const pai = {}, nome = {}, raiz = new Set();
  for (const w of t.PROJWBS) { pai[w.wbs_id] = w.parent_wbs_id; nome[w.wbs_id] = w.wbs_name; if (w.proj_node_flag === "Y") raiz.add(w.wbs_id); }
  const cache = {};
  const cadeia = (w) => { if (cache[w]) return cache[w]; const c = []; let x = w; while (x in pai && !raiz.has(x)) { c.push(nome[x]); x = pai[x]; } return (cache[w] = c.reverse()); };
  return Object.fromEntries(t.TASK.map((a) => [a.task_id, cadeia(a.wbs_id)]));
}

/* ============================================================== DCMA 14 pontos */
const DUROS = new Set(["CS_MSO", "CS_MEO", "CS_MSOB", "CS_MEOB", "CS_MANDSTART", "CS_MANDFIN"]);
const r1 = (x) => Math.round(x * 10) / 10;
// dias úteis de seg a sex no intervalo [a, b) (datas ISO), como numpy.busday_count
function diasUteis(a, b) {
  let n = 0; for (let d = Date.parse(a + "T00:00Z"), f = Date.parse(b + "T00:00Z"); d < f; d += 864e5) { const w = new Date(d).getUTCDay(); if (w && w < 6) n++; }
  return n;
}
const maisUm = (iso) => new Date(Date.parse(iso.slice(0, 10) + "T00:00Z") + 864e5).toISOString().slice(0, 10);

/** Atividade que define o término (em aberto, maior término previsto; a primeira em caso de empate). */
function atividadeFim(T) { let f = null; for (const a of T) if (a.status_code !== "TK_Complete" && (!f || a.early_end_date > f.early_end_date)) f = a; return f; }

/** O que cada ponto do DCMA mede (texto do relatório e da tela; também vale para análises salvas antes). */
export const DESCR_DCMA = {
  1: "Atividades em aberto sem predecessora ou sem sucessora", 2: "Vínculos com lag negativo", 3: "Vínculos com lag positivo",
  4: "Vínculos do tipo término-início (FS)", 5: "Restrições de data rígidas", 6: "Folga total acima de 44 dias úteis",
  7: "Folga total negativa", 8: "Duração original acima de 44 dias úteis", 9: "Datas reais no futuro ou previstas no passado",
  10: "Tarefas sem recurso", 11: "Previstas na linha de base até o data date e não concluídas",
  12: "Caminho crítico contínuo do término até as atividades em andamento",
  13: "Caminho crítico mais a folga do término, dividido pelo caminho crítico", 14: "Concluídas ÷ previstas para concluir na linha de base até o data date",
};
export function dcma(t, bl = null, limiteDias = 44) {
  if (!t.TASK.some((a) => a.status_code !== "TK_Complete" && ["TT_Task", "TT_FinMile", "TT_Mile"].includes(a.task_type)))
    throw new Error("todas as atividades deste cronograma estão concluídas: não há prazo nem risco a analisar");
  const DD = t.PROJECT[0].last_recalc_date, P = t.TASKPRED;
  const hpdCal = Object.fromEntries(t.CALENDAR.map((c) => [c.clndr_id, num(c.day_hr_cnt) || 8]));
  const eap = caminhoEap(t);
  const T0 = t.TASK.map((a) => {
    const hpd = hpdCal[a.clndr_id] || 8, tf = num(a.total_float_hr_cnt), od = num(a.target_drtn_hr_cnt);
    return { ...a, hpd, tf, od, TF_d: r1(tf / hpd), OD_d: r1(od / hpd), EAP: (eap[a.task_id] || []).slice(-2).join(" / ") };
  });
  // marcos (TT_Mile/TT_FinMile) ficam fora da contagem: os vínculos não-FS e as folgas deles poluem os 14 pontos
  const MARCO = new Set(["TT_Mile", "TT_FinMile"]);
  const T = T0.filter((a) => !["TT_LOE", "TT_WBS", ...MARCO].includes(a.task_type));
  const inc = T.filter((a) => a.status_code !== "TK_Complete"), tarefas = inc.filter((a) => a.task_type === "TT_Task" || a.task_type === "TT_Rsrc");
  const res = [], listas = {};
  const at = (a, extra = {}) => ({ id: a.task_code, nome: a.task_name, eap: a.EAP, status: a.status_code.replace("TK_", ""), ...extra });
  const add = (n, nome, falhas, base, lim, ok, obs, lista) => {
    const pct = base ? falhas / base : 0;
    res.push({ n, nome, falhas, base, pct, lim, passa: ok(pct), obs: DESCR_DCMA[n] ?? obs }); listas[n] = lista;
  };
  // 1 Logic
  const temP = new Set(P.map((p) => p.task_id)), temS = new Set(P.map((p) => p.pred_task_id));
  let x = inc.filter((a) => !temP.has(a.task_id) || !temS.has(a.task_id));
  add(1, "Logic", x.length, inc.length, "≤ 5%", (p) => p <= 0.05, "Atividades em aberto sem predecessora ou sem sucessora (marcos não contam)",
    x.map((a) => at(a, { falta: !temP.has(a.task_id) && !temS.has(a.task_id) ? "Sem predecessora e sucessora" : !temP.has(a.task_id) ? "Sem predecessora" : "Sem sucessora" })));
  // 2-4 vínculos com a sucessora em aberto
  const porId = Object.fromEntries(T0.map((a) => [a.task_id, a])), idsInc = new Set(inc.map((a) => a.task_id));
  const Pi = P.filter((p) => idsInc.has(p.task_id) && !MARCO.has(porId[p.pred_task_id]?.task_type)).map((p) => {
    const lag = num(p.lag_hr_cnt), pr = porId[p.pred_task_id], su = porId[p.task_id];
    return { pred: pr?.task_code, suc: su.task_code, nome: su.task_name, tipo: p.pred_type.replace("PR_", ""), lagH: lag, lagD: pr ? r1(lag / pr.hpd) : null };
  });
  x = Pi.filter((p) => p.lagH < 0); add(2, "Leads", x.length, Pi.length, "0%", (p) => p === 0, "Vínculos com lag negativo", x);
  x = Pi.filter((p) => p.lagH > 0); add(3, "Lags", x.length, Pi.length, "≤ 5%", (p) => p <= 0.05, "Vínculos com lag positivo", x);
  x = Pi.filter((p) => p.tipo !== "FS");
  add(4, "Relationship Types", x.length, Pi.length, "FS ≥ 85%", (p) => p <= 0.15, `${((1 - (Pi.length ? x.length / Pi.length : 0)) * 100).toFixed(1).replace(".", ",")}% dos vínculos são FS, sem os vínculos de marcos (lista = vínculos não FS)`, x);
  // 5 restrições
  x = inc.filter((a) => DUROS.has(a.cstr_type) || DUROS.has(a.cstr_type2));
  const leves = inc.filter((a) => a.cstr_type && !DUROS.has(a.cstr_type));
  add(5, "Hard Constraints", x.length, inc.length, "≤ 5%", (p) => p <= 0.05,
    "Restrições leves (não contam): " + (leves.map((a) => a.task_code + " " + a.cstr_type).join(", ") || "nenhuma"), x.map((a) => at(a, { restricao: a.cstr_type || a.cstr_type2, data: a.cstr_date })));
  // 6-8 folga e duração
  x = inc.filter((a) => a.tf > limiteDias * a.hpd).sort((a, b) => b.TF_d - a.TF_d);
  add(6, "High Float", x.length, inc.length, "≤ 5%", (p) => p <= 0.05, `Folga total > ${limiteDias} dias úteis`, x.map((a) => at(a, { folga: a.TF_d, termino: a.early_end_date })));
  x = inc.filter((a) => a.tf < 0).sort((a, b) => a.TF_d - b.TF_d);
  add(7, "Negative Float", x.length, inc.length, "0%", (p) => p === 0, "Folga total < 0", x.map((a) => at(a, { folga: a.TF_d, termino: a.early_end_date })));
  x = tarefas.filter((a) => a.od > limiteDias * a.hpd).sort((a, b) => b.OD_d - a.OD_d);
  add(8, "High Duration", x.length, tarefas.length, "≤ 5%", (p) => p <= 0.05, `Duração original > ${limiteDias} dias úteis (tarefas, sem marcos)`, x.map((a) => at(a, { duracao: a.OD_d })));
  // 9 datas inválidas (comparação de texto, como no Python)
  x = [...T.filter((a) => a.act_start_date > DD || a.act_end_date > DD).map((a) => at(a, { problema: "Data real depois do data date" })),
    ...inc.filter((a) => a.status_code === "TK_NotStart" && a.early_start_date < DD).map((a) => at(a, { problema: "Início previsto antes do data date" })),
    ...inc.filter((a) => a.early_end_date < DD).map((a) => at(a, { problema: "Término previsto antes do data date" }))];
  add(9, "Invalid Dates", x.length, T.length, "0%", (p) => p === 0, "Datas reais futuras ou previstas no passado", x);
  // 10 recursos
  const q = {}; for (const r of t.TASKRSRC) q[r.task_id] = (q[r.task_id] || 0) + num(r.target_qty);
  x = tarefas.filter((a) => !(a.task_id in q)); const simb = tarefas.filter((a) => a.task_id in q && q[a.task_id] <= 1);
  add(10, "Resources", x.length, tarefas.length, "0%", (p) => p === 0,
    `Tarefas sem nenhum recurso. Obs.: ${simb.length} tarefas têm recurso com quantidade ≤ 1 (peso simbólico) e não contam como falha`, x.map((a) => at(a)));
  // 11 e 14 (baseline)
  let dev = null, M = null;
  if (bl) {
    const B = {}; for (const b of bl.TASK) if (b.task_type === "TT_Task" || b.task_type === "TT_Rsrc") (B[b.task_code] ||= []).push(b.target_end_date);
    M = T.flatMap((a) => (B[a.task_code] || []).map((f) => ({ ...a, BL_fim: f })));
    dev = M.filter((a) => a.BL_fim <= DD);
    x = dev.filter((a) => a.status_code !== "TK_Complete" || a.act_end_date > a.BL_fim).sort((a, b) => a.BL_fim.localeCompare(b.BL_fim));
    add(11, "Missed Tasks", x.length, dev.length, "≤ 5%", (p) => p <= 0.05, "Término na LB até o data date e não concluídas no prazo",
      x.map((a) => at(a, { fimLB: a.BL_fim, fimReal: a.act_end_date, termino: a.early_end_date, situacao: a.status_code !== "TK_Complete" ? "Não concluída" : "Concluída após a LB" })));
  }
  // 12 Critical Path Test (aproximado pelo driving path que o P6 gravou)
  const fim = atividadeFim(T0), dr = new Set(T0.filter((a) => a.driving_path_flag === "Y").map((a) => a.task_id));
  const prd = {}; for (const p of P) (prd[p.task_id] ||= []).push(p.pred_task_id);
  const vistos = new Set([fim.task_id]); let fila = [fim.task_id];
  while (fila.length) { const prox = []; for (const a of fila) for (const p of prd[a] || []) if (dr.has(p) && !vistos.has(p)) { vistos.add(p); prox.push(p); } fila = prox; }
  const cam = T0.filter((a) => vistos.has(a.task_id)), ini = cam.filter((a) => a.status_code === "TK_Active" || a.early_start_date <= DD);
  res.push({ n: 12, nome: "Critical Path Test", falhas: null, base: null, pct: null, lim: "Passa/Não passa", passa: ini.length > 0,
    obs: DESCR_DCMA[12] });
  listas[12] = cam.sort((a, b) => a.early_start_date.localeCompare(b.early_start_date)).map((a) => at(a, { inicio: a.early_start_date, termino: a.early_end_date, folga: a.TF_d }));
  // 13 CPLI e 14 BEI
  const cpl = diasUteis(maisUm(DD), maisUm(fim.early_end_date)), tf = fim.tf / fim.hpd, cpli = (cpl + tf) / cpl;
  res.push({ n: 13, nome: "CPLI", falhas: +cpli.toFixed(3), base: null, pct: null, lim: "≥ 0,95", passa: cpli >= 0.95,
    obs: DESCR_DCMA[13] });
  if (bl) {
    const conc = M.filter((a) => a.status_code === "TK_Complete").length, bei = dev.length ? conc / dev.length : 1;
    res.push({ n: 14, nome: "BEI", falhas: Math.round(bei * 1000) / 1000, base: dev.length, pct: null, lim: "≥ 0,95", passa: bei >= 0.95,
      obs: DESCR_DCMA[14] });
  }
  res.sort((a, b) => a.n - b.n);
  return { res, listas };
}

/* ============================================================== calendários e CPM (passe de ida) */
const hDe = (s) => { const m = /^(\d{4})-(\d\d)-(\d\d)(?: (\d\d):(\d\d))?/.exec(String(s ?? "").trim()); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) / 36e5 : NaN; };

/** Eixo de tempo em horas a partir de "origem" (1º dia do mês, em horas UTC desde 1970). */
class Grade {
  constructor(origemH, anos) { const d = new Date(origemH * 36e5); this.o = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 36e5; this.H = Math.floor(anos * 8760); }
  h(s) { return hDe(s) - this.o; }
  iso(x) { return Number.isFinite(x) ? new Date((this.o + x) * 36e5).toISOString().slice(0, 10) : null; }
}

const intervalos = (seg) => [...seg.matchAll(/s\|(\d\d:\d\d)\|f\|(\d\d:\d\d)/g)].map(([, s, f]) => {
  const a = +s.slice(0, 2) + s.slice(3) / 60, b = +f.slice(0, 2) + f.slice(3) / 60; return [a, b > a ? b : 24];   // f|00:00 = meia-noite do fim do dia
});

/** W[i] = horas trabalhadas acumuladas até a hora i. Converte tempo <-> trabalho. */
class Calendario {
  constructor(dados, g) {
    const [semTxt, excTxt = ""] = dados.split("Exceptions()");
    const semana = {}, pos = [...semTxt.matchAll(/\(0\|\|(\d)\(\)\(/g)].map((m) => [m.index, +m[1]]);
    pos.forEach(([p, k], i) => { semana[k] = intervalos(semTxt.slice(p, i + 1 < pos.length ? pos[i + 1][0] : semTxt.length)); });
    const exc = {}; for (const seg of excTxt.split(/\(d\|/).slice(1)) exc[+/^(\d+)/.exec(seg)[1] - 25569] = intervalos(seg);   // dia do Excel -> dia desde 1970
    const W = new Float64Array(g.H + 1), trab = new Uint8Array(g.H), dia0 = g.o / 24;
    for (let d = 0; d < Math.floor(g.H / 24); d++) {
      const dn = dia0 + d, ints = exc[dn] ?? semana[new Date(dn * 864e5).getUTCDay() + 1] ?? [];   // P6: 1 = domingo
      for (const [a, b] of ints) for (let h = d * 24 + Math.floor(a); h < d * 24 + Math.ceil(b); h++) trab[h] = 1;
    }
    for (let i = 0; i < g.H; i++) W[i + 1] = W[i] + trab[i];
    this.W = W;
  }
  w(t) {   // interpolação linear de W (como numpy.interp: fora da faixa, fica nas pontas)
    const W = this.W; if (!(t > 0)) return t <= 0 ? W[0] : NaN; if (t >= W.length - 1) return W[W.length - 1];
    const i = Math.floor(t); return W[i] + (t - i) * (W[i + 1] - W[i]);
  }
  inv(w) {   // primeiro instante em que o trabalho acumulado chega a w
    const W = this.W; if (Number.isNaN(w)) return NaN;
    let lo = 0, hi = W.length; while (lo < hi) { const m = (lo + hi) >> 1; if (W[m] < w) lo = m + 1; else hi = m; }
    const i = Math.min(lo, W.length - 1); return i - (W[i] - w);
  }
  somar(t, d) { return this.inv(this.w(t) + d); }
  subtrair(t, d) {
    const W = this.W, w = this.w(t) - d; if (Number.isNaN(w)) return NaN;
    let lo = 0, hi = W.length; while (lo < hi) { const m = (lo + hi) >> 1; if (W[m] <= w) lo = m + 1; else hi = m; }
    const i = Math.max(0, Math.min(lo - 1, W.length - 2)); return i + (w - W[i]);
  }
}
const CORRIDO = { somar: (t, d) => t + d };   // lag em horas corridas (24h x 7 dias)

function opcaoLag(t) {
  const v = String(t.SCHEDOPTIONS[0]?.sched_calendar_on_relationship_lag ?? "").toLowerCase();
  for (const [chave, op] of [["succ", "succ"], ["24", "24h"], ["proj", "proj"], ["pred", "pred"]]) if (v.includes(chave)) return op;
  return "pred";
}
const TIPOS = { PR_FS: 0, PR_SS: 1, PR_FF: 2, PR_SF: 3 };

/** Rede do CPM em vetores: tudo indexado pela posição da atividade em `A`. */
export function montarRede(t) {
  const datas = [], fins = [];
  for (const a of t.TASK) { for (const c of ["act_start_date", "target_start_date", "early_start_date"]) { const h = hDe(a[c]); if (h === h) datas.push(h); } const f = hDe(a.early_end_date); if (f === f) fins.push(f); }
  const min = Math.min(...datas), max = Math.max(...fins);
  const g = new Grade(min - 31 * 24, (max - min) / 24 / 365 + 4);   // folga de 4 anos para cenários pessimistas
  const cal = Object.fromEntries(t.CALENDAR.map((c) => [c.clndr_id, new Calendario(c.clndr_data, g)]));
  const A = t.TASK.filter((a) => ["TT_Task", "TT_FinMile", "TT_Mile"].includes(a.task_type));
  const ignoradas = t.TASK.filter((a) => ["TT_LOE", "TT_WBS", "TT_Rsrc"].includes(a.task_type)).length;
  const n = A.length, idx = Object.fromEntries(A.map((a, i) => [a.task_id, i]));
  const lagOp = opcaoLag(t), calProj = cal[t.PROJECT[0].clndr_id];
  const calLag = (p, s) => (lagOp === "succ" ? cal[s] : lagOp === "24h" ? CORRIDO : lagOp === "proj" ? calProj : cal[p]);
  const preds = A.map(() => []), suc = A.map(() => []);
  for (const p of t.TASKPRED) {
    const i = idx[p.task_id], j = idx[p.pred_task_id]; if (i == null || j == null) continue;
    preds[i].push({ j, tipo: TIPOS[p.pred_type] ?? 0, lag: num(p.lag_hr_cnt), lc: calLag(A[j].clndr_id, A[i].clndr_id) }); suc[j].push(i);
  }
  // ordem topológica (pilha, como no Python)
  const grau = preds.map((p) => p.length), fila = A.map((_, i) => i).filter((i) => !grau[i]), topo = [];
  while (fila.length) { const a = fila.pop(); topo.push(a); for (const s of suc[a]) if (!--grau[s]) fila.push(s); }
  if (topo.length !== n) throw new Error("Ciclo na lógica do cronograma");
  const st = A.map((a) => (a.status_code === "TK_Complete" ? 2 : a.status_code === "TK_Active" ? 1 : 0));
  return { g, A, n, idx, topo, preds, st, ignoradas, lagOp,
    cal: A.map((a) => cal[a.clndr_id]), rem: Float64Array.from(A, (a) => num(a.remain_drtn_hr_cnt)),
    fimMarco: A.map((a) => a.task_type === "TT_FinMile"), msoa: Float64Array.from(A, (a) => (a.cstr_type === "CS_MSOA" ? g.h(a.cstr_date) : NaN)),
    iniReal: Float64Array.from(A, (a) => g.h(a.act_start_date)), fimReal: Float64Array.from(A, (a) => g.h(a.act_end_date)),
    DD: g.h(t.PROJECT[0].last_recalc_date) };
}

/** Um cenário: dur[i] = duração restante (h). Preenche F (término) e cond (índice do vínculo condutor ou -1). */
export function calcular(R, dur, F, cond = null, S = new Float64Array(R.n), esRem = new Float64Array(R.n)) {
  const { topo, preds, st, cal, DD, msoa, iniReal, fimReal, fimMarco } = R;
  for (const a of topo) {
    if (st[a] === 2) { S[a] = iniReal[a]; F[a] = fimReal[a]; if (cond) cond[a] = -1; continue; }
    const iniciada = st[a] === 1; let es = DD, ef = -Infinity, bS = -1, bF = -1;
    if (!iniciada && msoa[a] === msoa[a]) es = Math.max(es, msoa[a]);
    const pa = preds[a];
    for (let k = 0; k < pa.length; k++) {
      const p = pa[k], tipo = p.tipo; let base;
      if (tipo === 0 || tipo === 2) base = F[p.j];
      else { if (iniciada) continue; base = S[p.j]; if (st[p.j] === 1) base = Math.max(base, esRem[p.j]); }
      const tt = p.lag ? p.lc.somar(base, p.lag) : base;
      if (tipo <= 1) { if (tt > es) { es = tt; bS = k; } } else if (tt > ef) { ef = tt; bF = k; }
    }
    let fin, ff;
    if (fimMarco[a]) { ff = ef > es; fin = Math.max(es, ef); }
    else { const c = cal[a], d = dur[a]; fin = c.somar(es, d); ff = ef > fin; if (ff) { fin = ef; es = c.subtrair(fin, d); } }
    esRem[a] = es; S[a] = iniciada ? iniReal[a] : es; F[a] = fin;
    if (cond) cond[a] = ff ? bF : bS;
  }
  return F;
}
export const deterministico = (R, fator = null) => calcular(R, fator ? R.rem.map((x, i) => x * fator(i)) : R.rem, new Float64Array(R.n));

/** Término recalculado × P6 para as atividades em aberto. */
export function verificar(R) {
  const F0 = deterministico(R), dif = [];
  R.A.forEach((a, i) => { if (R.st[i] !== 2) dif.push({ i, d: (F0[i] - R.g.h(a.early_end_date)) / 24 }); });
  const abs = dif.map((x) => Math.abs(x.d)).sort((a, b) => a - b);
  const fid = R.idx[atividadeFim(R.A).task_id];
  return { F0, fid, abertas: dif.length, ok: abs.filter((x) => x <= 1).length / (abs.length || 1), max: abs.at(-1) ?? 0, mediana: abs[abs.length >> 1] ?? 0,
    fimP6: R.A[fid].early_end_date.slice(0, 10), fimMotor: R.g.iso(F0[fid]),
    piores: dif.sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 10).map((x) => ({ id: R.A[x.i].task_code, nome: R.A[x.i].task_name, p6: R.A[x.i].early_end_date.slice(0, 10), motor: R.g.iso(F0[x.i]), dif: r1(x.d) })) };
}

/* ============================================================== Monte Carlo */
export const CONFIG_PADRAO = {
  cenarios: 2000, semente: 20261218, correlacao_categoria: 0.5,
  categoria_padrao: "Fixa (cura, indiretos mensais, mobilização, marcos)", categoria_aceleracao: "Fundação / Laje estaqueada",
  faixas: {
    "Dragagem": [0.9, 1, 1.3], "Fundação / Laje estaqueada": [0.9, 1, 1.25], "Construção – demais frentes": [0.9, 1, 1.2],
    "Suprimentos": [1, 1, 1.4], "Engenharia": [0.95, 1, 1.2], "Utilidades": [0.95, 1, 1.2], "Comissionamento": [0.95, 1, 1.2],
    "Data Book / As built": [0.95, 1, 1.2], "Licenças": [1, 1, 1.5], "Mobilização de equipamentos": [1, 1, 1.3],
    "Fixa (cura, indiretos mensais, mobilização, marcos)": [1, 1, 1],
  },
  regras: [
    { categoria: "Fixa (cura, indiretos mensais, mobilização, marcos)", nome_contem: ["cura"] },
    { categoria: "Dragagem", nome_contem: ["dragagem"] }, { categoria: "Dragagem", eap_contem: ["dragagem (cota)"] },
    { categoria: "Fundação / Laje estaqueada", nivel1: ["CONSTRUÇÃO E MONTAGEM"], nivel2_comeca: ["Fundação"] },
    { categoria: "Construção – demais frentes", nivel1: ["CONSTRUÇÃO E MONTAGEM"] },
    { categoria: "Suprimentos", nivel1: ["SUPRIMENTOS"] }, { categoria: "Engenharia", nivel1: ["ENGENHARIA"] },
    { categoria: "Utilidades", nivel1: ["UTILIDADES"] }, { categoria: "Comissionamento", nivel1: ["COMISSIONAMENTO"] },
    { categoria: "Data Book / As built", nivel2: ["Data Book - As Built"] }, { categoria: "Licenças", nivel2: ["Licenças e Alvarás"] },
    { categoria: "Mobilização de equipamentos", nivel2: ["Mobilização"] },
  ],
};

const testaRegra = (regra, nome, cad) => {
  const n1 = cad[0] ?? "", n2 = cad[1] ?? "", txt = cad.join(" / ").toLowerCase();
  const T = { nome_contem: (v) => v.some((s) => nome.includes(s.toLowerCase())), eap_contem: (v) => v.some((s) => txt.includes(s.toLowerCase())),
    nivel1: (v) => v.includes(n1), nivel2: (v) => v.includes(n2), nivel2_comeca: (v) => v.some((s) => n2.startsWith(s)) };
  return Object.entries(regra).every(([k, v]) => !T[k] || T[k](v));
};

/** Regras que não casam com nenhuma atividade, nem concluída: a EAP mudou de nome e a frente entraria sem variação. */
export const regrasSemUso = (R, eap, cfg) => cfg.regras
  .filter((g) => !R.A.some((a) => testaRegra(g, a.task_name.toLowerCase(), eap[a.task_id] || [])))
  .map((g) => `${g.categoria} (${Object.entries(g).filter(([k]) => k !== "categoria").flatMap(([, v]) => v).join(", ")})`);

/** Texto do XER: UTF-8 quando for válido; senão windows-1252 (o padrão do P6). */
export const textoXer = (buf) => { try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { return new TextDecoder("windows-1252").decode(buf); } };

export function categorizar(R, eap, cfg) {
  return R.A.map((a, i) => {
    if (a.task_type !== "TT_Task" || R.st[i] === 2) return cfg.categoria_padrao;
    const cad = eap[a.task_id] || [], nome = a.task_name.toLowerCase();
    return cfg.regras.find((g) => testaRegra(g, nome, cad))?.categoria ?? cfg.categoria_padrao;
  });
}

// gerador com semente (mulberry32) e sorteio triangular (inversa da acumulada)
function gerador(semente) { let s = semente >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const triangular = (u, lo, mo, hi) => { const c = (mo - lo) / (hi - lo); return u < c ? lo + Math.sqrt(u * (hi - lo) * (mo - lo)) : hi - Math.sqrt((1 - u) * (hi - lo) * (hi - mo)); };
export const percentil = (ord, q) => { const p = (q / 100) * (ord.length - 1), i = Math.floor(p); return ord[i] + (p - i) * ((ord[i + 1] ?? ord[i]) - ord[i]); };
const postos = (v) => { const o = [...v.keys()].sort((a, b) => v[a] - v[b]), r = new Float64Array(v.length); for (let i = 0; i < o.length;) { let j = i; while (j + 1 < o.length && v[o[j + 1]] === v[o[i]]) j++; for (let k = i; k <= j; k++) r[o[k]] = (i + j) / 2; i = j + 1; } return r; };
const correl = (a, b) => { const n = a.length, ma = a.reduce((s, x) => s + x, 0) / n, mb = b.reduce((s, x) => s + x, 0) / n; let c = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { c += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return c / Math.sqrt(va * vb); };

export function risco(R, t, cfg, aoProgresso = () => {}) {
  const eap = caminhoEap(t), cat = categorizar(R, eap, cfg), FX = cfg.faixas, N = +cfg.cenarios, rho = +cfg.correlacao_categoria;
  const semFaixa = [...new Set(cat)].filter((c) => !FX[c]); if (semFaixa.length) throw new Error("Categorias sem faixa: " + semFaixa.join(", "));
  const { n, A, g } = R, rnd = gerador(cfg.semente), cats = Object.keys(FX);
  const sorteioCat = Object.fromEntries(cats.map((c) => [c, new Float64Array(N)]));
  const v = verificar(R), F0 = v.F0, fid = v.fid;
  const Fs = new Float32Array(N * n), fim = new Float64Array(N), crit = new Uint32Array(n);   // término de cada atividade em cada cenário
  const dur = new Float64Array(n), F = new Float64Array(n), cond = new Int32Array(n), S = new Float64Array(n), esRem = new Float64Array(n);
  for (let s = 0; s < N; s++) {
    for (const c of cats) { const [lo, mo, hi] = FX[c]; sorteioCat[c][s] = lo < hi ? triangular(rnd(), lo, mo, hi) : 1; }
    for (let i = 0; i < n; i++) { const [lo, mo, hi] = FX[cat[i]]; dur[i] = lo === hi ? R.rem[i] : R.rem[i] * (rho * sorteioCat[cat[i]][s] + (1 - rho) * triangular(rnd(), lo, mo, hi)); }
    calcular(R, dur, F, cond, S, esRem);
    Fs.set(F, s * n); fim[s] = F[fid];
    for (let a = fid, k; a != null;) { crit[a]++; k = cond[a]; a = k >= 0 ? R.preds[a][k].j : null; }   // caminho condutor do cenário
    if (s % 100 === 99) aoProgresso((s + 1) / N);
  }
  const ord = Float64Array.from(fim).sort(), pt = (q) => percentil(ord, q);
  const doCenario = (i) => { const x = new Float64Array(N); for (let s = 0; s < N; s++) x[s] = Fs[s * n + i]; return x.sort(); };
  const abertas = A.map((_, i) => i).filter((i) => R.st[i] !== 2);
  // sensibilidade por categoria: correlação de postos e diferença entre os 10% piores e melhores sorteios
  const rf = postos(fim), sens = [];
  for (const c of cats) {
    const s = sorteioCat[c], qtd = abertas.filter((i) => cat[i] === c).length;
    if (!qtd || s.every((x) => x === s[0])) continue;
    const o = Float64Array.from(s).sort(), q1 = percentil(o, 10), q9 = percentil(o, 90);
    const media = (f) => { let t = 0, k = 0; for (let i = 0; i < N; i++) if (f(s[i])) { t += fim[i]; k++; } return t / k; };
    sens.push({ cat: c, n: qtd, correl: Math.round(correl(postos(s), rf) * 100) / 100, dias: r1((media((x) => x >= q9) - media((x) => x <= q1)) / 24) });
  }
  sens.sort((a, b) => b.dias - a.dias);
  // aceleração determinística: só a categoria escolhida, ou todas as frentes que não são fixas
  const acel = [0.95, 0.9, 0.8, 0.7].map((k) => ({ k, so: g.iso(deterministico(R, (i) => (cat[i] === cfg.categoria_aceleracao ? k : 1))[fid]),
    todas: g.iso(deterministico(R, (i) => (cat[i] !== cfg.categoria_padrao ? k : 1))[fid]) }));
  const criticidade = abertas.filter((i) => A[i].task_type === "TT_Task" && crit[i] / N >= 0.05)
    .map((i) => { const o = doCenario(i); return { id: A[i].task_code, nome: A[i].task_name, eap: (eap[A[i].task_id] || []).slice(-2).join(" / "), cat: cat[i], ic: crit[i] / N, p6: g.iso(F0[i]), p50: g.iso(percentil(o, 50)), p80: g.iso(percentil(o, 80)), _f0: F0[i] }; })
    .sort((a, b) => b.ic - a.ic || a._f0 - b._f0);
  const marcos = abertas.filter((i) => A[i].task_type === "TT_FinMile" || A[i].task_type === "TT_Mile")
    .map((i) => { const o = doCenario(i); return { id: A[i].task_code, nome: A[i].task_name, eap: (eap[A[i].task_id] || []).at(-1) ?? "", p6: g.iso(F0[i]), p50: g.iso(percentil(o, 50)), p80: g.iso(percentil(o, 80)), dias: Math.round((percentil(o, 80) - F0[i]) / 24), _f0: F0[i] }; })
    .sort((a, b) => a._f0 - b._f0);
  const prazoH = t.PROJECT[0].plan_end_date?.trim() ? g.h(t.PROJECT[0].plan_end_date) : null, det = F0[fid];
  const premissas = cats.map((c) => ({ cat: c, n: abertas.filter((i) => cat[i] === c).length, faixa: FX[c] }));
  // distribuição semanal do término (semana até sábado)
  const sem = {}; for (const x of fim) { const d = new Date((g.o + x) * 36e5); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() + ((6 - d.getUTCDay() + 7) % 7)); const k = d.toISOString().slice(0, 10); sem[k] = (sem[k] || 0) + 1; }
  return {
    N, det: g.iso(det), probDet: fim.filter((x) => x <= det + 8).length / N, prazo: prazoH == null ? null : g.iso(prazoH),
    probPrazo: prazoH == null ? null : fim.filter((x) => x <= prazoH).length / N,
    P: Object.fromEntries([10, 50, 80, 90].map((q) => [q, g.iso(pt(q))])), diasP80: prazoH == null ? null : Math.round((pt(80) - prazoH) / 24),
    sens, acel, criticidade, marcos, premissas, semFrente: regrasSemUso(R, eap, cfg), distribuicao: Object.entries(sem).sort(), fimId: A[fid].task_code,
  };
}

/* ============================================================== Web Worker */
// Mensagens: {tipo: "analisar", xer, bl, cfg} -> {tipo: "progresso", etapa, p} … {tipo: "fim", resultado};
// {tipo: "simular", cfg} roda o Monte Carlo de novo com o mesmo XER; {tipo: "acelerar", cat, k} -> {tipo: "acelerado", data}.
if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) {
  let t = null, R = null, cat = null, fid = null;
  const ler = (buf) => lerXer(textoXer(buf));
  self.onmessage = ({ data: m }) => {
    try {
      if (m.tipo === "analisar") {
        self.postMessage({ tipo: "progresso", etapa: "Lendo o XER", p: 0 });
        t = ler(m.xer); const bl = m.bl ? ler(m.bl) : null;
        const P = t.PROJECT[0], info = { projeto: P.proj_short_name, dd: P.last_recalc_date.slice(0, 10), prazo: P.plan_end_date?.slice(0, 10) || null,
          atividades: t.TASK.length, vinculos: t.TASKPRED.length, baseline: bl ? bl.PROJECT[0].proj_short_name : null };
        self.postMessage({ tipo: "progresso", etapa: "DCMA", p: 0 });
        const d = dcma(t, bl);
        self.postMessage({ tipo: "progresso", etapa: "Motor do caminho crítico", p: 0 });
        R = montarRede(t); const v = verificar(R); fid = v.fid; delete v.F0;
        self.postMessage({ tipo: "parcial", resultado: { info, dcma: d, verificacao: { ...v, ignoradas: R.ignoradas, lag: R.lagOp } } });
        m.tipo = "simular";
      }
      if (m.tipo === "simular") {
        if (!R) throw new Error("Carregue o XER primeiro");
        cat = categorizar(R, caminhoEap(t), m.cfg);
        const r = risco(R, t, m.cfg, (p) => self.postMessage({ tipo: "progresso", etapa: "Monte Carlo", p }));
        self.postMessage({ tipo: "fim", risco: r });
      }
      if (m.tipo === "acelerar") self.postMessage({ tipo: "acelerado", data: R.g.iso(deterministico(R, (i) => (m.cat === "*" ? cat[i] !== m.padrao : cat[i] === m.cat) ? m.k : 1)[fid]) });
    } catch (e) { self.postMessage({ tipo: "erro", msg: e.message }); }
  };
}
