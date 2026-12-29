/* Leitura da Programação Semanal de Serviços (CSD-PROGRAMACAO_SEMANAL-Sxx.xlsx).
   Recebe o workbook já aberto pela SheetJS (XLSX.read com cellDates) e devolve a programação compacta.

   Abas reconhecidas (as ocultas são ignoradas), pelo cabeçalho "ID 6WLA" … "Atividade / Pacote de Trabalho":
     semana      "W0 …"     período de 7 dias (Fim do período = início + 6): metas diárias, status de liberação,
                            e o que se preenche no fim da semana: Avanço real (%), Concluída? (S/N) e Causa
     lookahead   "W1-W2 …"  período de 14 dias: o que vem nas duas semanas seguintes
   Linhas sem início/término são o "pacote" (atividade do P6) das linhas de baixo com o mesmo ID 6WLA.

   PPC (percentual de planos concluídos) = concluídas (S) ÷ atividades programadas na semana (linhas com
   algum dia dentro dos 7 dias do período). Sem nenhum S/N preenchido, o PPC fica "não apurado".
   Atividades com o mesmo "grupo" (ex.: as cotas de dragagem) valem por uma só: concluída quando todas estão, não concluída se
   alguma não está. */
const DIA = 864e5;
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const paraDia = (v) => {
  if (v instanceof Date) return Math.round((Date.UTC(v.getFullYear(), v.getMonth(), v.getDate())) / DIA);
  if (typeof v === "number" && v > 30000 && v < 80000) return v - 25569;            // número de série do Excel
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(v ?? "").trim());
  return m ? Date.UTC(+m[3], +m[2] - 1, +m[1]) / DIA : null;
};
export const diaISO = (d) => (d == null ? null : new Date(d * DIA).toISOString().slice(0, 10));

// colunas pelo texto do cabeçalho (o começo basta)
const COLS = {
  id6: "id 6wla", idP6: "id p6", disc: "disciplina", nome: "atividade", resp: "responsavel", ini: "inicio", fim: "termino",
  un: "unidade", qtd: "quantidade total", realAnt: "realizado anterior", metaDia: "meta diaria", metaSem: "meta semanal",
  status: "status make-ready", semIni: "semana de inicio", obs: "observacao", dias: "dias no periodo",
  avanco: "avanco real", concl: "concluida", causa: "causa",
};

// sem estas, o PPC e a tela da semana sairiam vazios sem ninguém perceber
const OBRIGATORIAS = ["idP6", "resp", "ini", "fim", "status", "avanco", "concl", "causa"];

/** Programação contida no workbook ou null se não for uma. */
export function lerProgramacao(wb, XLSX, nomeArquivo = "") {
  const abas = [];
  wb.SheetNames.forEach((nome, i) => {
    if (wb.Workbook?.Sheets?.[i]?.Hidden) return;
    const ws = wb.Sheets[nome];
    const L = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true });
    const h = L.findIndex((r) => r.some((c) => norm(c) === "id 6wla") && r.some((c) => norm(c).startsWith("atividade")));
    if (h < 0) return;
    const cab = L[h];
    const col = {};
    for (const [k, txt] of Object.entries(COLS)) { const j = cab.findIndex((c) => norm(c).startsWith(txt)); if (j >= 0) col[k] = j; }
    const falta = OBRIGATORIAS.filter((k) => col[k] == null);
    if (falta.length) throw new Error(`Programação: na aba ${nome} falta a coluna ${falta.map((k) => `"${COLS[k]}"`).join(", ")}`);
    const colDias = [];
    cab.forEach((c, j) => { const d = c instanceof Date || (typeof c === "number" && c > 40000) ? paraDia(c) : null; if (d != null) colDias.push([j, d]); });
    // rótulos do topo: o valor é a primeira célula preenchida à direita do rótulo
    const rot = (txt) => {
      for (const r of L.slice(0, h)) { const j = r.findIndex((c) => norm(c).startsWith(txt)); if (j >= 0) { const v = r.slice(j + 1).find((x) => x != null && x !== ""); if (v != null) return v; } }
      return null;
    };
    const ini = paraDia(rot("inicio do periodo")) ?? colDias[0]?.[1];
    const fim = paraDia(rot("fim do periodo")) ?? colDias[colDias.length - 1]?.[1];
    const emissao = paraDia(rot("data de emissao"));
    const titulo = String(L.slice(0, h).flat().find((c) => /PROGRAMA/i.test(String(c ?? ""))) ?? "");
    const itens = [];
    let pacote = null;
    for (const r of L.slice(h + 1)) {
      const g = (k) => (col[k] != null ? r[col[k]] : null);
      const nomeAt = String(g("nome") ?? "").trim();
      if (!nomeAt || /^como usar|^fonte:|^avan[cç]o previsto/i.test(String(r[0] ?? ""))) continue;
      const iniI = paraDia(g("ini")), fimI = paraDia(g("fim"));
      const id6 = String(g("id6") ?? "").trim(), idP6 = String(g("idP6") ?? "").trim();
      if (iniI == null && fimI == null && !g("resp")) { pacote = { id6, idP6, nome: nomeAt }; continue; }
      const dias = {};
      for (const [j, d] of colDias) { const v = r[j]; if (v != null && v !== "") dias[diaISO(d)] = typeof v === "number" ? Math.round(v * 1000) / 1000 : 1; }
      const num = (k) => { const v = g(k); return typeof v === "number" ? Math.round(v * 1000) / 1000 : v == null || v === "" ? null : Number(String(v).replace(",", ".")) || null; };
      const c = String(g("concl") ?? "").trim().toUpperCase();
      itens.push({
        id6: id6 || pacote?.id6 || "", idP6: idP6 || pacote?.idP6 || "", disc: String(g("disc") ?? "").trim(),
        pacote: pacote && (pacote.id6 === id6 || !id6) && pacote.nome !== nomeAt ? pacote.nome : null,
        nome: nomeAt, resp: String(g("resp") ?? "").trim() || null, ini: diaISO(iniI), fim: diaISO(fimI),
        un: String(g("un") ?? "").trim() || null, qtd: num("qtd"), realAnt: num("realAnt"), metaDia: num("metaDia"), metaSem: num("metaSem"),
        status: String(g("status") ?? "").trim() || null, semIni: String(g("semIni") ?? "").trim() || null, obs: String(g("obs") ?? "").trim() || null,
        dias, avanco: num("avanco"), concl: c === "S" || c === "N" ? c : null, causa: String(g("causa") ?? "").trim() || null,
      });
    }
    abas.push({ aba: nome, tipo: fim - ini >= 13 ? "lookahead" : "semana", inicio: diaISO(ini), fim: diaISO(fim), emissao: diaISO(emissao),
      titulo, dias: colDias.map(([, d]) => diaISO(d)), itens });
  });
  if (!abas.length) return null;
  const semana = abas.find((a) => a.tipo === "semana") || null, look = abas.find((a) => a.tipo === "lookahead") || null;
  const ref = semana || look;
  const m = /\bS(\d{1,3})\b/.exec(ref.titulo) || /-S(\d{1,3})\b/i.exec(nomeArquivo);
  const prog = { versao: 1, arquivo: nomeArquivo, numero: m ? +m[1] : null, inicio: ref.inicio, fim: ref.fim, emissao: ref.emissao, semana, lookahead: look };
  prog.ppc = apurarPPC(semana);
  return prog;
}

/** Atividades com algum dia programado dentro da semana (a base do PPC). */
export const daSemana = (s) => s.itens.filter((x) => Object.keys(x.dias).some((d) => d >= s.inicio && d <= s.fim));

/** O que conta no PPC: cada atividade avulsa ou cada grupo → [{ nome, disc, pacote, concl, causa, itens }]. */
export function unidades(semana) {
  const l = [], grupos = new Map();
  for (const x of daSemana(semana)) {
    const g = x.grupo && grupos.get(x.grupo);
    if (g) { g.itens.push(x); continue; }
    const u = { nome: x.grupo || x.nome, disc: x.disc, pacote: x.grupo ? null : x.pacote, itens: [x] };
    if (x.grupo) grupos.set(x.grupo, u);
    l.push(u);
  }
  for (const u of l) {
    const nao = u.itens.filter((x) => x.concl === "N");
    u.concl = nao.length ? "N" : u.itens.every((x) => x.concl === "S") ? "S" : null;
    u.causa = nao.find((x) => x.causa)?.causa || null;
  }
  return l;
}

/** Junta as atividades em linhas, como no quadro da reunião: "Refeitório: [✔] Pintura do piso  [X] Sinalização".
    Na mesma linha ficam as do mesmo pacote com o mesmo começo ("Refeitório - …"); as que sobram, sob o nome do pacote. */
export function linhasEntregas(semana) {
  const grupos = new Map(), out = [], pal = (s) => s.split(/\s+/);
  for (const u of unidades(semana)) { const k = u.pacote ? `${u.disc}|${u.pacote}` : u; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(u); }
  for (const l of grupos.values()) {
    const resto = [], inicio = (u) => pal(u.nome).slice(0, 2).join(" "), com = (k) => l.filter((u) => inicio(u) === k);
    for (const k of new Set(l.map(inicio))) {
      const g = com(k);
      if (g.length < 2) { resto.push(...g); continue; }
      let n = 2; const P = g.map((u) => pal(u.nome));
      while (P.every((p) => p.length > n + 1 && p[n] === P[0][n])) n++;
      const traco = P[0].slice(0, n).findIndex((x) => /^[-–]$/.test(x)); if (traco > 0) n = traco + 1;      // "Refeitório - …": separa no traço
      if ((traco <= 0 && n < 3) || P.some((p) => p.length <= n)) { resto.push(...g); continue; }       // só duas palavras em comum ("Construção do") ou nomes iguais: vão sob o pacote
      out.push({ ordem: l.indexOf(g[0]), titulo: P[0].slice(0, n).join(" ").replace(/\s*[-–]$|\s+d[aeo]s?$/i, ""), itens: g.map((u, i) => ({ nome: P[i].slice(n).join(" ").replace(/^[-–]\s*/, ""), concl: u.concl, causa: u.causa })), l });
    }
    const it = (u) => ({ nome: u.nome, concl: u.concl, causa: u.causa });
    if (resto.length > 1) out.push({ ordem: l.indexOf(resto[0]), titulo: resto[0].pacote, itens: resto.map(it), l });
    else if (resto.length) out.push({ ordem: l.indexOf(resto[0]), titulo: null, itens: [{ ...it(resto[0]), nome: resto[0].nome + (resto[0].pacote && !resto[0].pacote.startsWith(inicio(resto[0])) ? ` – ${resto[0].pacote}` : "") }], l });
  }
  const g = [...grupos.values()];
  return out.sort((a, b) => g.indexOf(a.l) - g.indexOf(b.l) || a.ordem - b.ordem).map(({ titulo, itens }) => ({ titulo, itens }));
}

/** Repete em `para` os grupos de `de`, nas mesmas atividades ainda avulsas (só quando sobram duas ou mais). → mudou? */
export function copiarGrupos(de, para) {
  if (!de?.semana || !para?.semana) return false;
  const chave = (x) => norm(`${x.id6}|${x.disc}|${x.nome}`), dono = new Map(de.semana.itens.filter((x) => x.grupo).map((x) => [chave(x), x.grupo]));
  let mudou = false;
  for (const g of new Set(dono.values())) {
    const l = daSemana(para.semana).filter((x) => !x.grupo && dono.get(chave(x)) === g);
    if (l.length > 1) { l.forEach((x) => (x.grupo = g)); mudou = true; }
  }
  if (mudou) para.ppc = apurarPPC(para.semana);
  return mudou;
}

/** {programadas, concluidas, nao, pendentes, ppc (null = não apurado), causas: {texto: n}, restricoes: {status: n}} */
export function apurarPPC(semana) {
  if (!semana) return null;
  const l = unidades(semana);
  const r = { programadas: l.length, concluidas: 0, nao: 0, pendentes: 0, ppc: null, causas: {}, restricoes: {} };
  for (const x of l) {
    if (x.concl === "S") r.concluidas++; else if (x.concl === "N") { r.nao++; const c = x.causa || "(sem causa informada)"; r.causas[c] = (r.causas[c] || 0) + 1; } else r.pendentes++;
  }
  for (const x of daSemana(semana)) if (x.status) r.restricoes[x.status] = (r.restricoes[x.status] || 0) + 1;
  if (r.concluidas + r.nao > 0 && r.programadas) r.ppc = r.concluidas / r.programadas;
  return r;
}

/** Resumo de uma programação para o índice (PPC e contagens). */
export const resumoProgramacao = (p) => ({
  numero: p.numero, fim: p.fim, emissao: p.emissao, arquivo: p.arquivo,
  programadas: p.ppc?.programadas ?? 0, concluidas: p.ppc?.concluidas ?? 0, nao: p.ppc?.nao ?? 0, ppc: p.ppc?.ppc ?? null,
  lookahead: p.lookahead?.itens.length ?? 0,
});

/** Programação da semana que se abre no corte (domingo): a que começa nele ou na segunda seguinte; senão, a última antes. */
export const progDoCorte = (inicios, corte) => { const lim = new Date(Date.parse(corte) + 864e5).toISOString().slice(0, 10);
  return [...inicios].sort().reverse().find((i) => i <= lim); };

/** O PPC só aparece depois que a semana termina: a da semana em andamento ainda está incompleta. */
export const encerrada = (p, dia = new Date().toLocaleDateString("sv")) => p.fim <= dia;

/** Programação da semana que se encerrou no corte (27/12 → a que começa em 20/12 ou na segunda 21/12): é dela o PPC da apresentação. */
export const progEncerrada = (inicios, corte) => { const dia = (n) => new Date(Date.parse(corte) - n * 864e5).toISOString().slice(0, 10);
  return inicios.find((i) => i >= dia(7) && i <= dia(6)); };
