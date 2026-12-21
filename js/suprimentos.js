/* Leitura do Plano de Suprimentos (plano de compras, "WS-F3-CON-ENG-PLC-SUP-PLS-…xlsm").
   Usa só a aba "PLC RevN" de maior revisão; o resto da planilha não é lido.
   Cada linha é um item (ID da atividade do P6, descrição, pacote, situação no "FOLLOW UP DO STATUS" e a data de
   necessidade). As colunas são achadas pelo texto do cabeçalho, não pela posição. */
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const iso = (v) => {
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(v ?? "").trim());
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
};

/** Aba do plano (a "PLC RevN" de maior N) ou null se a planilha não parece o plano de suprimentos. */
export function abaSuprimentos(nomes) {
  const revs = nomes.map((n) => [n, /^plc rev\s*(\d+)/i.exec(n.trim())]).filter(([, m]) => m);
  return revs.length ? revs.sort((a, b) => b[1][1] - a[1][1])[0][0] : null;
}

// etapas em ordem de avanço; a situação da planilha cai numa delas
export const ETAPAS = ["Não iniciado", "Requisição", "Em cotação", "Em contratação", "Contratado", "Fabricação / a entregar", "Entregue"];
export const CONTRATADO = 4;
export function etapaDe(status) {
  const s = norm(status);
  if (/entregue/.test(s)) return 6;
  if (/fabrica|a entregar|transito|transporte/.test(s)) return 5;
  if (/^contratad/.test(s)) return 4;
  if (/contrata/.test(s)) return 3;
  if (/^em cota/.test(s)) return 2;
  if (/requisi/.test(s)) return 1;
  return 0;
}

const COLS = { id: "id", desc: "descricao", pacote: "pacote macro", status: "follow up do status", nec: "data inicio real",
  chegPrev: "data prevista de chegada", chegReal: "data real de chegada", estrat: "estrateg" };
export const CAMPOS = Object.keys(COLS);

export function lerSuprimentos(wb, XLSX, aba, nomeArquivo = "") {
  const L = XLSX.utils.sheet_to_json(wb.Sheets[aba], { header: 1, raw: true, defval: null, blankrows: false });
  const h = L.findIndex((l) => l.some((c) => norm(c) === "id") && l.some((c) => norm(c).startsWith("follow up do status")));
  if (h < 0) throw new Error(`Suprimentos: não achei o cabeçalho (ID / FOLLOW UP DO STATUS) na aba ${aba}`);
  const col = {};
  for (const [k, t] of Object.entries(COLS)) {
    const j = L[h].findIndex((c) => (k === "id" || k === "desc" ? norm(c) === t : norm(c).startsWith(t)));
    if (j < 0) throw new Error(`Suprimentos: falta a coluna "${t}" na aba ${aba}`);
    col[k] = j;
  }
  // "Data de Atualização:23/11/2026" fica no cabeçalho do plano
  let atualizado = null;
  for (const l of L.slice(0, h)) for (const c of l) { const m = /atualiza[cç][aã]o:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/i.exec(String(c ?? "")); if (m && !atualizado) atualizado = iso(m[1]); }
  const itens = [];
  for (const l of L.slice(h + 1)) {
    if (!l[col.id] || !l[col.desc]) continue;                  // linhas de seção (LAJE ESTAQUEADA, PAVIMENTAÇÃO…) e vazias
    itens.push(CAMPOS.map((k) => (["nec", "chegPrev", "chegReal"].includes(k) ? iso(l[col[k]]) : String(l[col[k]] ?? "").trim() || null)));
  }
  if (!itens.length) throw new Error(`Suprimentos: nenhum item na aba ${aba}`);
  return { versao: 1, arquivo: nomeArquivo, aba, atualizado, campos: CAMPOS, itens };
}

/** Itens por etapa; os que precisam chegar até `ate` (ISO) e ainda não estão contratados, agrupados por
    descrição e etapa (a data mais cedo); e as entregas atrasadas: chegada prevista até o corte e sem chegada real. */
export function situacaoSuprimentos(d, corte, ate) {
  const I = Object.fromEntries(d.campos.map((c, i) => [c, i]));
  const porEtapa = ETAPAS.map(() => 0);
  const grupos = new Map(), atras = new Map(), frentes = new Map();
  for (const x of d.itens) {
    const e = etapaDe(x[I.status]); porEtapa[e]++;
    if (e < CONTRATADO) { const f = x[I.pacote] || "Sem pacote"; frentes.set(f, (frentes.get(f) || 0) + 1); }
    if (e < ETAPAS.length - 1 && x[I.chegPrev] && x[I.chegPrev] <= corte && !x[I.chegReal]) {
      const g = atras.get(x[I.desc]);
      if (!g) atras.set(x[I.desc], { desc: x[I.desc], etapa: e, cheg: x[I.chegPrev], n: 1 });
      else { g.n++; if (x[I.chegPrev] < g.cheg) g.cheg = x[I.chegPrev]; }
    }
    if (e >= CONTRATADO || !x[I.nec] || x[I.nec] > ate) continue;
    const k = x[I.desc] + "|" + e, g = grupos.get(k);
    if (!g) grupos.set(k, { desc: x[I.desc], etapa: e, nec: x[I.nec], n: 1 });
    else { g.n++; if (x[I.nec] < g.nec) g.nec = x[I.nec]; }
  }
  const atencao = [...grupos.values()].sort((a, b) => a.nec.localeCompare(b.nec));
  const atrasadas = [...atras.values()].sort((a, b) => a.cheg.localeCompare(b.cheg));
  return { total: d.itens.length, porEtapa, atencao, vencidos: atencao.filter((g) => g.nec <= corte).length, atrasadas,
    porFrente: [...frentes].map(([frente, n]) => ({ frente, n })).sort((a, b) => b.n - a.n) };
}

export const resumoSuprimentos = (d) => ({ arquivo: d.arquivo, atualizado: d.atualizado, itens: d.itens.length });
