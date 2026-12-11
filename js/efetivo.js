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

export function lerApropriacao(wb, XLSX, nomeArquivo = "") {
  const dias = [], meses = {}, nomesFuncao = {};
  for (const nome of wb.SheetNames) {
    if (!/^\d{8}$/.test(nome)) continue;
    const iso = `${nome.slice(0, 4)}-${nome.slice(4, 6)}-${nome.slice(6, 8)}`, mes = iso.slice(0, 7);
    const L = XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, raw: true, defval: null, blankrows: true });
    // resumo da própria obra
    const iR = L.findIndex((l) => l.some((c) => /RESUMO DI/.test(norm(c))));
    if (iR < 0) continue;
    const val = (txt) => {
      const l = L.slice(iR, iR + 8).find((x) => x.some((c) => norm(c).startsWith(txt)));
      const ns = (l || []).filter((c) => typeof c === "number");
      return ns.length >= 2 ? { hh: ns[0], n: ns[1] } : { hh: null, n: ns[0] ?? 0 };
    };
    const ind = val("EFETIVO INDIRETO"), dir = val("EFETIVO DIRETO"), ter = val("TERCEIRIZADOS"), afa = val("AFASTADOS");
    dias.push([iso, ind.n, dir.n, ter.n, afa.n, ind.hh, dir.hh, ter.hh, afa.hh]);
    // pessoas por função (só contagem): A = 1 (mobilizado), E = função; seção = linha com função e sem nome
    const m = meses[mes] ??= { dias: 0, funcoes: {} };
    m.dias++;
    let sec = "";
    for (let i = 2; i < iR; i++) {
      const l = L[i], a = l[0], d = l[3], e = l[4];
      if ((d == null || d === "") && typeof e === "string" && e.trim()) { sec = norm(e); continue; }
      if (a !== 1 || !e) continue;
      const cl = CLASSE(sec); if (!cl) continue;
      const k = normFuncao(e); nomesFuncao[k] ??= String(e).trim();
      const f = m.funcoes[k] ??= [0, cl]; f[0]++;
    }
  }
  if (!dias.length) return null;
  dias.sort((a, b) => a[0].localeCompare(b[0]));
  return { versao: 1, arquivo: nomeArquivo, ultimoDia: dias[dias.length - 1][0], dias, meses, nomesFuncao,
    camposDia: ["data", "moi", "mod", "ter", "afastados", "hhMoi", "hhMod", "hhTer", "hhAfastados"] };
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
