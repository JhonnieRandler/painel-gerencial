/* Efetivo: apropriação diária (realizado) e histograma de mão de obra da proposta (previsto).

   Apropriação (APROPRIACAO_DIARIA_CSD_aaaammdd.xlsx): uma aba por dia (nome aaaammdd). Cada aba tem as
   pessoas por seção (GERENCIA, ENGENHARIA, ADMINISTRAÇÃO, OPERACIONAL…, TERCEIRIZADOS…, REBOCADOR…,
   AFASTADOS…) e no fim o RESUMO DIÁRIO da própria obra: efetivo indireto (MOI), direto (MOD),
   terceirizados e afastados — em pessoas e, nas abas mais novas, em HH.
   NADA de nomes ou matrículas é guardado: só contagens por dia, por categoria e por função.

   Histograma previsto: CSV "HISTOGRAMA PREVISTO - MÃO DE OBRA" (gerado da proposta, rev 2), uma linha por
   função com o tipo (MOI/MOD) e a quantidade de cada mês (colunas aaaa-mm). */
export const normFuncao = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase()
  .replace(/\(.*?\)/g, "").replace(/\bNOTURN[OA]\b/g, "").replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toUpperCase();

/** A planilha é uma apropriação diária? (a maioria das abas com nome aaaammdd) */
export const ehApropriacao = (nomes) => nomes.filter((n) => /^\d{8}$/.test(n)).length >= Math.max(1, nomes.length / 2);

const CLASSE = (sec) => (/^(GERENCIA|ENGENHARIA|ADMINISTRA|INTEGRA)/.test(sec) ? "MOI" : /^AFASTAD/.test(sec) ? null
  : /^(TERCEIRIZ|LANCHA|REBOCADOR)/.test(sec) ? "TER" : "MOD");

/* Guarda: (1) os totais do RESUMO DIÁRIO só do último dia enviado (presentes por categoria, afastados e HH);
   (2) de cada mês, só o quadro do ÚLTIMO dia apropriado:
   contratados por classe (MOI / MOD próprio / terceirizados, contando os afastados) e por função. É esse
   quadro que se compara com o histograma da proposta. */
export function lerApropriacao(wb, XLSX, nomeArquivo = "") {
  const dias = [], ultimo = {}, nomesFuncao = {}, classeDe = {};
  const abas = wb.SheetNames.filter((n) => /^\d{8}$/.test(n)).sort();
  for (const nome of abas) {
    const iso = `${nome.slice(0, 4)}-${nome.slice(4, 6)}-${nome.slice(6, 8)}`, mes = iso.slice(0, 7);
    const L = XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, raw: true, defval: null, blankrows: true });
    const iR = L.findIndex((l) => l.some((c) => /RESUMO DI/.test(norm(c))));
    if (iR < 0) continue;
    const val = (txt) => {
      const l = L.slice(iR, iR + 8).find((x) => x.some((c) => norm(c).startsWith(txt)));
      const ns = (l || []).filter((c) => typeof c === "number");
      return ns.length >= 2 ? { hh: ns[0], n: ns[1] } : { hh: null, n: ns[0] ?? 0 };
    };
    const ind = val("EFETIVO INDIRETO"), dir = val("EFETIVO DIRETO"), ter = val("TERCEIRIZADOS"), afa = val("AFASTADOS");
    dias.push([iso, ind.n, dir.n, ter.n, afa.n, ind.hh, dir.hh, ter.hh, afa.hh]);
    // pessoas do dia por função (A = 1: mobilizado; seção = linha com função e sem nome). Só contagens.
    // Colunas pelo título: a ordem de NOME e FUNÇÃO já mudou na planilha, e um nome nunca pode ser lido como função.
    const iC = L.slice(0, 6).findIndex((l) => l.some((c) => norm(c) === "NOME")), cab = (L[iC] || []).map(norm);
    const [jA, jD, jE] = ["MOBILIZADO", "NOME", "FUNCAO"].map((t) => {
      const j = cab.indexOf(t);
      if (j < 0) throw new Error(`Apropriação: falta a coluna ${t} na aba ${nome}`);
      return j;
    });
    const pessoas = [];
    let sec = "";
    for (let i = iC + 1; i < iR; i++) {
      const l = L[i], a = l[jA], d = l[jD], e = l[jE];
      if ((d == null || d === "") && typeof e === "string" && e.trim()) { sec = norm(e); continue; }
      if (+a !== 1 || !e) continue;
      const k = normFuncao(e); nomesFuncao[k] ??= String(e).trim();
      const cl = CLASSE(sec);
      if (cl) { classeDe[k] ??= {}; classeDe[k][cl] = (classeDe[k][cl] || 0) + 1; }
      pessoas.push([k, cl ?? (/TERCEIRIZ/.test(sec) ? "TER" : "AFA")]);   // AFA = afastado do consórcio: classe pela função
    }
    if (!pessoas.length && ind.n + dir.n + ter.n > 0) throw new Error(`Apropriação: a aba ${nome} tem efetivo no resumo, mas nenhuma pessoa com MOBILIZADO = 1`);
    if (!ultimo[mes] || iso >= ultimo[mes].dia) ultimo[mes] = { dia: iso, pessoas, afastados: afa.n };
  }
  if (!dias.length) return null;
  dias.sort((a, b) => a[0].localeCompare(b[0]));
  // classe mais vista da função nas seções da obra (MOI ou MOD); sem registro = MOD
  const daFuncao = (k) => { const c = classeDe[k] || {}; return (c.MOI || 0) > (c.MOD || 0) ? "MOI" : "MOD"; };
  const meses = {};
  for (const [mes, u] of Object.entries(ultimo)) {
    const cont = { MOI: 0, MOD: 0, TER: 0 }, funcoes = {};
    for (const [k, c0] of u.pessoas) {
      const cl = c0 === "AFA" ? daFuncao(k) : c0;
      cont[cl]++; const f = funcoes[k] ??= [0, 0, 0]; f[cl === "MOI" ? 0 : cl === "MOD" ? 1 : 2]++;
    }
    meses[mes] = { dia: u.dia, cont, afastados: u.afastados, funcoes };
  }
  const usados = new Set(Object.values(meses).flatMap((m) => Object.keys(m.funcoes)));
  for (const k of Object.keys(nomesFuncao)) if (!usados.has(k)) delete nomesFuncao[k];
  return { versao: 4, arquivo: nomeArquivo, primeiroDia: dias[0][0], ultimoDia: dias[dias.length - 1][0], nDias: dias.length,
    ultimo: dias[dias.length - 1], meses, nomesFuncao,
    camposUltimo: ["data", "moi", "mod", "ter", "afastados", "hhMoi", "hhMod", "hhTer", "hhAfastados"] };
}

/** Junta ao arquivo novo os meses já publicados que ele não traz (a planilha pode recomeçar na virada do ano).
    Mês que está nos dois: vale o do arquivo novo. mantidos = os meses que vieram do anterior. */
export function juntarMeses(novo, ant) {
  const mantidos = Object.keys(ant?.meses || {}).filter((m) => !novo.meses[m]).sort();
  if (!mantidos.length) return { doc: novo, mantidos };
  const recente = ant.ultimoDia > novo.ultimoDia ? ant : novo;
  return { mantidos, doc: { ...novo, meses: { ...Object.fromEntries(mantidos.map((m) => [m, ant.meses[m]])), ...novo.meses },
    nomesFuncao: { ...ant.nomesFuncao, ...novo.nomesFuncao }, ultimo: recente.ultimo, ultimoDia: recente.ultimoDia,
    primeiroDia: ant.primeiroDia < novo.primeiroDia ? ant.primeiroDia : novo.primeiroDia } };
}

/* ----------------------------------------------------------------------- funções agrupadas e classe MOI/MOD
   Configuração do usuário (documento efetivo/config): {grupos: {funçãoNormalizada: "NOME DO GRUPO"},
   classe: {linha: "MOI" | "MOD"}}. "linha" = nome do grupo (se a função estiver num) ou a função normalizada.
   A classe do usuário vale sobre a da planilha; sem ela: a do histograma da proposta, senão a da apropriação
   (MOI se a maioria das pessoas da função estava em seções de MOI; terceirizados contam como MOD). */
/** Contagens [MOI, MOD, terceirizados] de uma função no quadro do mês (aceita o formato antigo [n, classe]). */
export const contagensFuncao = (f) => (f.length === 3 ? f : f[1] === "MOI" ? [f[0], 0, 0] : f[1] === "TER" ? [0, 0, f[0]] : [0, f[0], 0]);

/** Modelo do efetivo com a configuração aplicada: linhas (função ou grupo), previsto e contratados por mês. */
export function modeloEfetivo(ap, hist, cfg = {}) {
  const grupos = cfg.grupos || {}, classeU = cfg.classe || {};
  const linhaDe = (k) => grupos[k] || k;
  const L = new Map();                     // linha -> {chave, nome, funcoes:Set, tipoHist, cont:[moi,mod,ter] total}
  const lin = (k, nome) => {
    const c = linhaDe(k);
    let o = L.get(c);
    if (!o) L.set(c, (o = { chave: c, nome: grupos[k] ? c : nome, funcoes: new Set(), tipoHist: null, ap: [0, 0, 0], prev: false }));
    o.funcoes.add(k); return o;
  };
  if (hist) for (const f of hist.funcoes) { const o = lin(normFuncao(f.funcao), f.funcao); o.tipoHist ??= f.tipo; o.prev = true; }
  if (ap) for (const m of Object.values(ap.meses)) for (const [k, f] of Object.entries(m.funcoes)) {
    const o = lin(k, ap.nomesFuncao[k] || k), c = contagensFuncao(f); for (let i = 0; i < 3; i++) o.ap[i] += c[i];
  }
  for (const o of L.values()) {
    o.classePlanilha = o.tipoHist ?? (o.ap[0] > o.ap[1] + o.ap[2] ? "MOI" : "MOD");
    o.classe = classeU[o.chave] === "MOI" || classeU[o.chave] === "MOD" ? classeU[o.chave] : o.classePlanilha;
  }
  const classeF = (k) => L.get(linhaDe(k))?.classe ?? "MOD";
  /** contratados de um mês: {MOI, MOD, TER (terceirizados dentro do MOD), linhas: Map(linha -> n)} */
  const real = (mes) => {
    const q = ap?.meses[mes]; if (!q) return null;
    const r = { MOI: 0, MOD: 0, TER: 0, linhas: new Map() };
    for (const [k, f] of Object.entries(q.funcoes)) {
      const c = contagensFuncao(f), n = c[0] + c[1] + c[2], cl = classeF(k);
      r[cl] += n; if (cl === "MOD") r.TER += c[2];
      const l = linhaDe(k); r.linhas.set(l, (r.linhas.get(l) || 0) + n);
    }
    return r;
  };
  /** previsto da proposta num mês: {MOI, MOD, linhas: Map} */
  const prev = (mes) => {
    if (!hist) return null; const i = hist.meses.indexOf(mes); if (i < 0) return null;
    const r = { MOI: 0, MOD: 0, linhas: new Map() };
    for (const f of hist.funcoes) { const k = normFuncao(f.funcao), l = linhaDe(k); r[classeF(k)] += f.v[i]; r.linhas.set(l, (r.linhas.get(l) || 0) + f.v[i]); }
    return r;
  };
  return { linhas: L, real, prev, linhaDe };
}

/** Histograma previsto (CSV ; ) ou null se o texto não for um. */
export function lerHistograma(texto, nomeArquivo = "") {
  const L = String(texto).replace(/^﻿/, "").split(/\r?\n/).map((l) => l.split(";"));
  if (!/HISTOGRAMA PREVISTO/i.test(L[0]?.[0] || "")) return null;
  const h = L.findIndex((l) => /^item$/i.test((l[0] || "").trim()));
  if (h < 0) throw new Error("Histograma: falta a linha de cabeçalho (Item;Função;Tipo;Pico;aaaa-mm…)");
  const cab = L[h].map((c) => c.trim());
  const jM = cab.map((c, j) => (/^\d{4}-\d{2}$/.test(c) ? j : -1)).filter((j) => j >= 0);
  const jT = cab.findIndex((c) => /^tipo/i.test(c));
  const funcoes = [];
  for (const l of L.slice(h + 1)) {
    if (!l[1]?.trim()) continue;
    const t = String(l[jT] || "").trim().toUpperCase();
    funcoes.push({ item: l[0].trim(), funcao: l[1].trim(), tipo: t === "MOI" ? "MOI" : "MOD",
      v: jM.map((j) => Number(String(l[j] ?? "").replace(",", ".")) || 0) });
  }
  return { versao: 1, arquivo: nomeArquivo, fonte: (L[0][1] || "").trim(), meses: jM.map((j) => cab[j]), funcoes };
}
