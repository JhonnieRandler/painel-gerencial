/* Leitura do Boletim de Medição do cliente ("Medição Cliente.xlsm"), aberto pela SheetJS só com as abas
   RESUMO e CAPEX (a planilha inteira tem ~28 MB; o resto não é lido).

   RESUMO  quadro de faturamento por BM (adiantamento, medição de serviços, faturamento direto, valor bruto,
           retenções, desconto do adiantamento, glosa, impostos, líquido), linha ACUM. e o quadro "RESUMO"
           (valor contratual, saldo contratual, pago acumulado, saldo de adiantamento...).
   CAPEX   por pacote (código CRE.TSV-…), por mês: previsto (LB nos BMs fechados, replanejado depois) e
           realizado (medido). Só o primeiro bloco (o de baixo é o faturamento direto consumido).

   Tudo é localizado pelo texto dos cabeçalhos, não pela posição das células. */
const norm = (s) => String(s ?? "").replace(/[º°]/g, "o").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const num = (v) => (typeof v === "number" ? v : v == null || v === "" ? null : Number(String(v).replace(/\./g, "").replace(",", ".")) || null);
const mesDe = (v) => {
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}`;
  if (typeof v === "number" && v > 30000) { const d = new Date((v - 25569) * 864e5); return d.toISOString().slice(0, 7); }
  return null;
};
const r2 = (v) => (v == null ? null : Math.round(v * 100) / 100);

/** A planilha parece uma medição? (pelos nomes das abas) */
export const ehMedicao = (nomes) => ["RESUMO", "CAPEX", "BMM"].every((n) => nomes.includes(n));
export const ABAS_MEDICAO = ["RESUMO", "CAPEX"];

// colunas do quadro de faturamento: chave -> começo do cabeçalho (normalizado)
const COLS = { n: "no med", comp: "competencia", adiant: "adiantamento", servicos: "medicao servicos", aditivos: "aditivos",
  reajuste: "reajuste", fd: "faturamento direto", bruto: "valor bruto", retencao: "retencao contratual",
  descAdiant: "valor desconto", glosa: "glosa", iss: "retencao: iss", inss: "retencao: inss", liquido: "valor liquido" };
export const CAMPOS_QUADRO = Object.keys(COLS);

export function lerMedicao(wb, XLSX, nomeArquivo = "") {
  const tab = (n) => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null, blankrows: true });
  const R = tab("RESUMO");
  // cabeçalho do contrato: "Nº MEDIÇÃO:" e "PERÍODO:" (valor na célula à direita); valor do contrato abaixo do rótulo
  const aDireita = (txt) => { for (const l of R) { const j = l.findIndex((c) => norm(c).startsWith(txt)); if (j >= 0) return l.slice(j + 1).find((x) => x != null && x !== ""); } return null; };
  const abaixo = (txt) => { for (let i = 0; i < R.length; i++) { const j = R[i].findIndex((c) => norm(c).startsWith(txt)); if (j >= 0) return R[i + 1]?.[j]; } return null; };
  const numero = num(aDireita("no medicao")), periodo = String(aDireita("periodo") ?? "").trim(), contrato = num(abaixo("valor total do contrato"));

  // quadro de faturamento
  const h = R.findIndex((l) => l.some((c) => norm(c).startsWith("no med")) && l.some((c) => norm(c).startsWith("competencia")));
  if (h < 0) throw new Error("Medição: não achei o quadro de faturamento (Nº MED. / Competência) na aba RESUMO");
  const col = {};
  for (const [k, t] of Object.entries(COLS)) { const j = R[h].findIndex((c) => norm(c).startsWith(t)); if (j < 0) throw new Error(`Medição: falta a coluna "${t}" no quadro de faturamento da aba RESUMO`); col[k] = j; }
  const quadro = []; let acum = null, acumPct = null;
  for (let i = h + 1; i < R.length; i++) {
    const l = R[i], n0 = l[col.n];
    if (norm(n0).startsWith("acum")) {
      acum = Object.fromEntries(CAMPOS_QUADRO.filter((k) => k !== "n" && k !== "comp").map((k) => [k, r2(num(l[col[k]]))]));
      const p = R[i + 1]; if (p) acumPct = Object.fromEntries(CAMPOS_QUADRO.filter((k) => k !== "n" && k !== "comp").map((k) => [k, num(p[col[k]])]));
      break;
    }
    if (typeof n0 !== "number") continue;
    const linha = CAMPOS_QUADRO.map((k) => (k === "comp" ? mesDe(l[col.comp]) : r2(num(l[col[k]]))));
    if (linha.slice(2).some((v) => v)) quadro.push(linha);            // só BMs com algum valor
  }
  // quadro "RESUMO" (rótulos numa linha, valores na de baixo)
  const resumo = {};
  const iR = R.findIndex((l, i) => i > h && norm(l[1]) === "resumo");
  if (iR >= 0) R[iR].forEach((c, j) => { if (c && j > 1) { const v = num(R[iR + 1]?.[j]); if (v != null) resumo[String(c).replace(/:\s*$/, "").trim()] = r2(v); } });

  // CAPEX por pacote
  const C = tab("CAPEX");
  const hc = C.findIndex((l) => norm(l[1]) === "activity name");
  if (hc < 0) throw new Error("Medição: não achei o cabeçalho da aba CAPEX (Activity Name)");
  const colMes = [];                                   // [{mes, jPrev, jReal, tipo}]
  C[hc].forEach((c, j) => { const m = mesDe(c); if (m && !colMes.some((x) => x.mes === m)) colMes.push({ mes: m, jPrev: j, jReal: j + 1, tipo: /replan/i.test(String(C[hc + 1]?.[j] ?? "")) ? "replan" : "lb" }); });
  const pacotes = [];
  for (let i = hc + 1; i < C.length; i++) {
    const l = C[i];
    if (l.every((x) => x == null || x === "")) { if (pacotes.length) break; else continue; }
    if (norm(l[1]) === "activity name" || /consumido/i.test(String(l[0] ?? ""))) break;
    if (!l[1] || num(l[2]) == null) continue;
    pacotes.push({ codigo: String(l[0] ?? "").trim(), nome: String(l[1]).trim(), total: r2(num(l[2])),
      prev: colMes.map((m) => r2(num(l[m.jPrev])) || 0), real: colMes.map((m) => r2(num(l[m.jReal]))) });
  }
  const ult = quadro[quadro.length - 1];
  const competencia = ult?.[1] ?? null;
  return {
    versao: 1, arquivo: nomeArquivo, numero: numero ?? ult?.[0] ?? null, competencia, periodo, contrato: r2(contrato),
    campos: CAMPOS_QUADRO, quadro, acum, acumPct, resumo,
    capex: { meses: colMes.map((m) => m.mes), tipos: colMes.map((m) => m.tipo), pacotes },
  };
}

/** Resumo de uma medição para o índice. */
export const resumoMedicao = (m) => {
  const u = m.quadro[m.quadro.length - 1] || [], I = Object.fromEntries(m.campos.map((c, i) => [c, i]));
  return { numero: m.numero, servicos: u[I.servicos] ?? null, acum: m.acum?.servicos ?? null, pct: m.contrato ? (m.acum?.servicos ?? 0) / m.contrato : null,
    liquido: u[I.liquido] ?? null, arquivo: m.arquivo };
};
