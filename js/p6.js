/* Leitura dos extratos do Primavera P6 (os mesmos CSV que alimentam o Power BI).
   Módulo puro: recebe o TEXTO dos arquivos e devolve o "cronograma" compacto que vai para o Firebase.
   Roda no navegador (aba Fechar semana) e no Node (ferramentas/testar_p6.mjs), sem dependências.

   Arquivos reconhecidos pelo cabeçalho (o nome do arquivo não importa):
     activities  Activities.csv            atividades: datas, linha de base, folga, status, EAP
     wbs         WBS.csv                   nomes da EAP
     eps         Project_EPS.csv           data de corte (Data Date) e linha de base do projeto
     resources   Resources.csv             nomes e unidades dos recursos
     baselines   Project Baselines.csv     (opcional, só informativo)
     prev | real | tend | saldo            fQuantidades_*: quantidade por DIA, atividade e recurso
   O tipo de fQuantidades (previsto, real, tendência, saldo) vem do nome do arquivo, porque o cabeçalho
   é igual nos quatro.

   O cronograma guarda as quantidades por SEMANA (domingo a sábado, como a programação semanal),
   só onde há valor: ~2 MB em vez dos ~55 MB diários. */

export const RECURSO_PESO = "OTWS_AVFIS_POND";
const SEMANA = "bi-virada-2026-11-29";   // recurso "Ponderador OTWS": peso do avanço físico (soma = valor do contrato)
const DIA = 864e5;

/* ---------- utilidades ---------- */
/** Número no formato do P6 em português: "1.234,56", "$34.413,06", "-30,00", "20,00". Vazio = null. */
export function num(s) {
  if (s == null) return null;
  let t = String(s).trim().replace(/[R$\s%]/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}
/** Dia (número de dias desde 1970, em UTC) de "dd/mm/aaaa" (aceita sufixos do P6 como " A" e "*"). */
export function diaBR(s) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(s || "").trim());
  return m ? Date.UTC(+m[3], +m[2] - 1, +m[1]) / DIA : null;
}
/** Dia de "Fm/d/aaaa" (cabeçalho dos fQuantidades, formato americano). */
function diaCab(s) {
  const m = /^F(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(s || "").trim());
  return m ? Date.UTC(+m[3], +m[1] - 1, +m[2]) / DIA : null;
}
export const diaParaISO = (d) => (d == null ? null : new Date(d * DIA).toISOString().slice(0, 10));
export const isoParaDia = (s) => (s ? Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / DIA : null);
/** Domingo da semana do dia (dia 0 = 01/01/1970, quinta-feira). */
export const domingo = (d) => d - ((d + 4) % 7);
/** Número do mês (ano × 12 + mês 0-11) de um dia. */
export const mesNum = (d) => { const x = new Date(d * DIA); return x.getUTCFullYear() * 12 + x.getUTCMonth(); };
/* Semana da obra como a coluna "Semana Obra" do Power BI: domingo a sábado até 21/11/2026; 22/11 a 29/11 é
   uma semana de 8 dias; de 30/11/2026 em diante, segunda a domingo (o domingo da data de corte fecha a semana).
   Devolve o domingo que rotula a semana do dia d (índice = (rótulo - s0) / 7). */
export const VIRADA_SEMANA = Date.UTC(2026, 10, 29) / DIA;
export const semanaDe = (d) => domingo(d >= VIRADA_SEMANA ? d - 1 : d);
/** Primeiro e último dia da semana rotulada pelo domingo r. */
export const limitesSemana = (r) => [r >= VIRADA_SEMANA ? r + 1 : r, r >= VIRADA_SEMANA - 7 ? r + 7 : r + 6];
/** Primeiro e último dia da semana da obra de uma programação que começa no dia iso (as planilhas vão de domingo a sábado). */
export const semanaObra = (iso) => limitesSemana(domingo(isoParaDia(iso)));

/** Linhas de um CSV separado por ";" (respeita aspas). */
function linhas(texto) {
  const t = String(texto || "").replace(/^﻿/, "");
  const out = [];
  for (const l of t.split(/\r?\n/)) {
    if (!l.trim()) continue;
    if (!l.includes('"')) { out.push(l.split(";")); continue; }
    const c = []; let cur = "", q = false;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (ch === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (ch === ";" && !q) { c.push(cur); cur = ""; }
      else cur += ch;
    }
    c.push(cur); out.push(c);
  }
  return out;
}
/** Tabela {cab, idx, dados} achando a linha de cabeçalho que contém a coluna `chave`. */
function tabela(texto, chave) {
  const L = linhas(texto);
  const h = L.findIndex((r) => r.some((x) => x.trim() === chave));
  if (h < 0) return null;
  const cab = L[h].map((x) => x.trim());
  const idx = {}; cab.forEach((k, i) => { if (!(k in idx)) idx[k] = i; });
  return { cab, idx, dados: L.slice(h + 1) };
}

/* ---------- identificação dos arquivos ---------- */
/** Tipo do arquivo pelo cabeçalho (e pelo nome, no caso dos fQuantidades). null = não reconhecido. */
export function identificar(nome, texto) {
  const ini = String(texto || "").slice(0, 4000);
  const n = String(nome || "").toLowerCase();
  if (/(^|;)\s*Activity ID\s*;/.test(ini) && /Resource ID/.test(ini) && /;F\d{1,2}\/\d{1,2}\/\d{4}/.test(ini)) {
    if (/previst/.test(n)) return "prev";
    if (/real/.test(n)) return "real";
    if (/tend/.test(n)) return "tend";
    if (/saldo/.test(n)) return "saldo";
    return "quantidades?";
  }
  if (/Activity ID;Activity Status;Activity Name/.test(ini)) return "activities";
  if (/^﻿?WBS Code;/.test(ini) && /WBS Name/.test(String(texto).slice(0, 20000))) return "wbs";
  if (/^﻿?Project ID;Project Name;/.test(ini) && /Data Date/.test(ini)) return "eps";
  if (/Resource ID;Resource Name;Resource Type/.test(ini)) return "resources";
  if (/Project ID;Date Added;Data Date/.test(ini)) return "baselines";
  return null;
}
export const NOMES_TIPO = {
  activities: "Atividades (Activities)", wbs: "EAP (WBS)", eps: "Projetos (Project_EPS)", resources: "Recursos (Resources)",
  baselines: "Linhas de base (Project Baselines)", prev: "Quantidades — Previsto (linha de base)", real: "Quantidades — Real",
  tend: "Quantidades — Tendência", saldo: "Quantidades — Saldo", "quantidades?": "Quantidades (tipo não identificado pelo nome)",
};

/* ---------- leitura ---------- */
// campos de cada atividade, na ordem em que ficam no array (economiza espaço no Firebase)
export const CAMPOS_ATIV = ["id", "nome", "status", "critica", "eap", "blIni", "blFim", "ini", "fim", "realIni", "realFim", "folga", "varFim"];

function lerAtividades(texto) {
  const t = tabela(texto, "Activity ID");
  if (!t) throw new Error("Activities: cabeçalho não encontrado");
  const g = (r, k) => (t.idx[k] != null ? (r[t.idx[k]] ?? "").trim() : "");
  const STATUS = { "Not Started": 0, "In Progress": 1, "Completed": 2 };
  const projetos = {};
  const ativ = [];
  for (const r of t.dados) {
    const id = g(r, "Activity ID");
    if (!id || id === "Total") continue;
    const proj = g(r, "Project ID");
    projetos[proj] = (projetos[proj] || 0) + 1;
    ativ.push([
      id, g(r, "Activity Name"), STATUS[g(r, "Activity Status")] ?? 0, g(r, "Critical") === "Yes" ? 1 : 0,
      g(r, "WBS Path"),
      diaBR(g(r, "BL Project Start")), diaBR(g(r, "BL Project Finish")),
      diaBR(g(r, "Start")), diaBR(g(r, "Finish")),
      diaBR(g(r, "Actual Start")), diaBR(g(r, "Actual Finish")),
      num(g(r, "Total Float")), num(g(r, "Variance - BL Project Finish Date")),
    ]);
  }
  const projetoId = Object.entries(projetos).sort((a, b) => b[1] - a[1])[0]?.[0] || "";
  const linha = t.dados.find((r) => g(r, "Project ID") === projetoId);
  return { ativ, projetoId, projetoNome: linha ? g(linha, "Project Name") : "" };
}

function lerWbs(texto, projetoId) {
  const t = tabela(texto, "WBS Code");
  if (!t) throw new Error("WBS: cabeçalho não encontrado");
  const iC = t.idx["WBS Code"], iN = t.idx["WBS Name"];
  const eap = {};
  for (const r of t.dados) {
    const code = (r[iC] || "").trim();
    if (!code) continue;
    const partes = code.split(",");
    if (projetoId && partes[0] !== projetoId) continue;
    eap[partes.slice(1).join(",")] = (r[iN] || "").trim();       // "" = raiz (nome do projeto)
  }
  return eap;
}

function lerEps(texto, projetoId) {
  const t = tabela(texto, "Project ID");
  if (!t) return null;
  const g = (r, k) => (t.idx[k] != null ? (r[t.idx[k]] ?? "").trim() : "");
  const r = t.dados.find((x) => g(x, "Project ID") === projetoId);
  return r ? { dataDate: diaBR(g(r, "Data Date")), baseline: g(r, "Project Baseline"), nome: g(r, "Project Name") } : null;
}

function lerRecursos(texto) {
  const t = tabela(texto, "Resource ID");
  if (!t) return {};
  const out = {};
  for (const r of t.dados) {
    const id = (r[t.idx["Resource ID"]] || "").trim();
    if (id) out[id] = { nome: (r[t.idx["Resource Name"]] || "").trim(), tipo: (r[t.idx["Resource Type"]] || "").trim(), un: (r[t.idx["Unit of Measure"]] || "").trim() };
  }
  return out;
}

/** fQuantidades diário -> linhas {a: atividade, r: recurso, sem: {domingo: soma}} e, só do recurso de peso
    (R$), a soma por mês {"aaaa-mm": v} — total e só dos dias a partir de `corte` (para a tendência). */
function lerQuantidades(texto, corte = null) {
  const L = linhas(texto);
  const cab = L[0].map((x) => x.trim());
  const iA = cab.indexOf("Activity ID"), iR = cab.indexOf("Resource ID");
  if (iA < 0 || iR < 0) throw new Error("fQuantidades: colunas Activity ID / Resource ID não encontradas");
  const colDia = cab.map((c) => diaCab(c));
  // semanas como no Power BI (ver semanaDe): o domingo da data de corte fecha a semana — o P6 lança realizado nele
  const colDom = colDia.map((d) => (d == null ? null : semanaDe(d)));
  const colMes = colDia.map((d) => (d == null ? null : new Date(d * DIA).toISOString().slice(0, 7)));
  const mes = {}, mesApos = {};
  const out = [];
  let dMin = Infinity, dMax = -Infinity;
  for (let k = 1; k < L.length; k++) {
    const r = L[k];
    const a = (r[iA] || "").trim(), rec = (r[iR] || "").trim();
    if (!a || !rec) continue;
    let sem = null, mesL = null, dia = null;     // mesL: por mês, só o recurso de peso (e, com corte, só depois dele); dia: diário, só o recurso de peso
    for (let i = 0; i < r.length; i++) {
      const s = colDom[i];
      if (s == null) continue;
      const x = r[i];
      if (!x || x === "0" || x === "0,00") continue;
      const v = num(x);
      if (!v) continue;
      (sem || (sem = new Map())).set(s, (sem?.get(s) || 0) + v);
      if (s < dMin) dMin = s; if (s > dMax) dMax = s;
      if (rec === RECURSO_PESO) {
        const m = colMes[i]; mes[m] = (mes[m] || 0) + v;
        (dia || (dia = new Map())).set(colDia[i], (dia.get(colDia[i]) || 0) + v);
        if (corte != null && colDia[i] > corte) mesApos[m] = (mesApos[m] || 0) + v;
        if (corte == null || colDia[i] > corte) (mesL || (mesL = new Map())).set(m, (mesL.get(m) || 0) + v);
      }
    }
    if (sem) out.push({ a, r: rec, sem, mesL, dia });
  }
  return { linhas: out, dMin, dMax, mes, mesApos };
}

/** Curva diária do recurso de peso por atividade: {id: [primeiroDiaISO, v0, v1, ...]}, cada valor em pontos-base
    (1/10000) do total da atividade. Avanço na data = soma até a data / soma de tudo (js/recortes.js).
    Arredonda o acumulado, não cada dia: senão o erro dos dias se soma (chegou a 0,18% numa atividade). */
export function curvasDiarias(q) {
  const porAtiv = new Map();
  for (const { a, dia } of q.linhas) if (dia) {
    const m = porAtiv.get(a) || porAtiv.set(a, new Map()).get(a);
    for (const [d, v] of dia) m.set(d, (m.get(d) || 0) + v);
  }
  const out = {};
  for (const [a, m] of porAtiv) {
    const ds = [...m.keys()].sort((x, y) => x - y), tot = [...m.values()].reduce((s, v) => s + v, 0);
    if (!ds.length || !(tot > 0)) continue;
    const vals = new Array(ds.at(-1) - ds[0] + 1).fill(0);
    let acum = 0, antes = 0;
    for (const d of ds) { acum += m.get(d); const ate = Math.round((acum / tot) * 1e4); vals[d - ds[0]] = ate - antes; antes = ate; }
    out[a] = [diaParaISO(ds[0]), ...vals];
  }
  return out;
}

/**
 * Monta o cronograma a partir dos textos {tipo: texto}. Obrigatórios: activities, wbs, real, tend.
 * prev pode faltar se `prevAnterior` (as quantidades previstas do cronograma já salvo) for passado:
 * a linha de base não muda toda semana.
 */
export function montarCronograma(arqs, { prevAnterior = null } = {}) {
  for (const k of ["activities", "wbs", "real", "tend"]) if (!arqs[k]) throw new Error(`Falta o arquivo: ${NOMES_TIPO[k]}`);
  if (!arqs.prev && !prevAnterior) throw new Error(`Falta o arquivo: ${NOMES_TIPO.prev}`);
  if (!arqs.prev && prevAnterior.semana !== SEMANA) throw new Error(`O previsto salvo usa outro calendário de semanas: inclua o ${NOMES_TIPO.prev}.`);
  const A = lerAtividades(arqs.activities);
  const eap = lerWbs(arqs.wbs, A.projetoId);
  const eps = arqs.eps ? lerEps(arqs.eps, A.projetoId) : null;
  const recInfo = arqs.resources ? lerRecursos(arqs.resources) : {};

  const Q = { real: lerQuantidades(arqs.real) };
  // data de corte: a do P6 (Project_EPS); sem ele, a do nome do projeto ou o domingo que fecha a última semana com
  // realizado. Sai antes de ler a tendência, que só conta depois do corte (o que já foi feito está no realizado)
  let dataDate = eps?.dataDate ?? null, origemCorte = "Project_EPS";
  if (dataDate == null) {
    const m = /(\d{4})-(\d{2})-(\d{2})/.exec(A.projetoId);
    if (m) { dataDate = Date.UTC(+m[1], +m[2] - 1, +m[3]) / DIA; origemCorte = "nome do projeto"; }
    else { dataDate = Q.real.dMax + 7; origemCorte = "última semana com realizado"; }
  }
  Q.tend = lerQuantidades(arqs.tend, dataDate);
  if (arqs.prev) Q.prev = lerQuantidades(arqs.prev);

  // semana 1 = domingo da semana do primeiro dia com quantidade (ou da 1ª data da linha de base)
  let ini = Math.min(...Object.values(Q).map((q) => q.dMin));
  if (prevAnterior) ini = Math.min(ini, prevAnterior.s0);
  const blIni = Math.min(...A.ativ.map((a) => a[5] ?? Infinity));
  if (Number.isFinite(blIni)) ini = Math.min(ini, domingo(blIni));
  const s0 = domingo(ini);

  // índices de atividades e recursos
  const idxAtiv = new Map(A.ativ.map((a, i) => [a[0], i]));
  const recursos = [], idxRec = new Map();
  const rIdx = (id) => {
    if (!idxRec.has(id)) { idxRec.set(id, recursos.length); const inf = recInfo[id] || {}; recursos.push([id, inf.nome || "", inf.tipo || "", inf.un || ""]); }
    return idxRec.get(id);
  };
  if (prevAnterior) prevAnterior.recursos.forEach((r) => rIdx(r[0]));
  rIdx(RECURSO_PESO);

  const semIdx = (dom) => Math.round((dom - s0) / 7);
  const faltando = new Set();
  /** linhas compactas: [atividade, recurso, semanaInicial, v0, v1, ...] (denso entre a 1ª e a última semana com valor) */
  const compactar = (q) => {
    const out = [];
    for (const { a, r, sem } of q.linhas) {
      const ia = idxAtiv.get(a);
      if (ia == null) { faltando.add(a); continue; }
      const ks = [...sem.keys()].map(semIdx).sort((x, y) => x - y);
      const k0 = ks[0], k1 = ks[ks.length - 1];
      const vals = new Array(k1 - k0 + 1).fill(0);
      for (const [d, v] of sem) vals[semIdx(d) - k0] += v;
      out.push([ia, rIdx(r), k0, ...vals.map((v) => Math.round(v * 100) / 100)]);
    }
    return out;
  };
  const q = { real: compactar(Q.real), tend: compactar(Q.tend) };
  // por mês e por atividade, só o recurso de peso: [atividade, mêsInicial, v0, v1, ...] (mês 0 = o de s0).
  // Dá a curva mensal exata ("Mês Fechado" do BI) de qualquer recorte da EAP. tend = só depois do corte.
  const mesBase = mesNum(s0);
  const compactarMes = (qq) => {
    const out = [];
    for (const { a, mesL } of qq.linhas) {
      const ia = idxAtiv.get(a); if (ia == null || !mesL) continue;
      const ms = [...mesL.keys()].map((m) => +m.slice(0, 4) * 12 + +m.slice(5, 7) - 1 - mesBase).sort((x, y) => x - y);
      const vals = new Array(ms.at(-1) - ms[0] + 1).fill(0);
      for (const [m, v] of mesL) vals[+m.slice(0, 4) * 12 + +m.slice(5, 7) - 1 - mesBase - ms[0]] += v;
      out.push([ia, ms[0], ...vals.map((v) => Math.round(v * 100) / 100)]);
    }
    return out;
  };
  const qm = { real: compactarMes(Q.real), tend: compactarMes(Q.tend) };
  if (Q.prev) qm.prev = compactarMes(Q.prev);
  else if (prevAnterior.qm?.prev) {
    const desl = mesNum(prevAnterior.s0) - mesBase;
    qm.prev = [];
    for (const [ia, m0, ...vals] of prevAnterior.qm.prev) { const nIa = idxAtiv.get(prevAnterior.ativ[ia][0]); if (nIa != null) qm.prev.push([nIa, m0 + desl, ...vals]); }
  }
  if (Q.prev) q.prev = compactar(Q.prev);
  else {
    // reaproveita o previsto salvo: remapeia atividade/recurso/semana para os índices novos
    const desl = Math.round((prevAnterior.s0 - s0) / 7);
    q.prev = [];
    for (const [ia, ir, k0, ...vals] of prevAnterior.q.prev) {
      const id = prevAnterior.ativ[ia][0], nIa = idxAtiv.get(id);
      if (nIa == null) { faltando.add(id); continue; }
      q.prev.push([nIa, rIdx(prevAnterior.recursos[ir][0]), k0 + desl, ...vals]);
    }
  }

  // valores mensais do recurso de peso (R$): linha de base, realizado e tendência (realizado + saldo replanejado)
  const r2 = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v * 100) / 100]));
  const tendM = { ...Q.real.mes };
  for (const [m, v] of Object.entries(Q.tend.mesApos)) tendM[m] = (tendM[m] || 0) + v;
  const mensal = { prev: r2(Q.prev ? Q.prev.mes : prevAnterior.mensal?.prev || {}), real: r2(Q.real.mes), tend: r2(tendM) };

  return {
    versao: 1,
    mensal,                                   // {prev, real, tend}: {"aaaa-mm": R$} do recurso de peso
    projeto: { id: A.projetoId, nome: eps?.nome || A.projetoNome, baseline: eps?.baseline || "", dataDate, origemCorte },
    s0,                                       // domingo da semana 1 (limites de cada semana: limitesSemana)
    semana: SEMANA,
    eap,                                      // {"6,1,1": "Área 02", ...}
    campos: CAMPOS_ATIV,
    ativ: A.ativ,
    recursos,                                 // [[id, nome, tipo, unidade]]
    q,                                        // {prev, real, tend}: linhas compactas
    qm: qm.prev ? qm : null,                  // {prev, real, tend}: por mês, recurso de peso (null = previsto antigo, sem meses)
    prevDe: arqs.prev ? "arquivo" : "cronograma anterior",
    // curvas diárias do recurso de peso (previsto e tendência) para o cronograma comum dos controles; não vai para o
    // cronograma do painel (publicarSemana tira). Sem o arquivo do previsto, prev = null (o comum mantém o anterior).
    diario: { prev: Q.prev ? curvasDiarias(Q.prev) : null, tend: curvasDiarias(Q.tend) },
    avisos: faltando.size ? [`${faltando.size} ${faltando.size === 1 ? "atividade" : "atividades"} dos fQuantidades não estão no Activities (ignoradas): ${[...faltando].slice(0, 8).join(", ")}${faltando.size > 8 ? "…" : ""}`] : [],
  };
}
