/* Six Week Look Ahead (6WLA): leitura da planilha de controle "WS-F3-ENG-CON-PLC-PLN-6WL-…xlsx" e a aba do painel.
   Lê só 00_Setup (semanas W-1 a W6 e data da reunião), 01_Lookahead_Atividades e 02_Plano_Restricoes; o
   dashboard da planilha é refeito aqui, com as mesmas regras: a semana da atividade é a do início de tendência,
   bloqueada = tem restrição pendente, a semana da restrição é a "Semana da Ação" e o IRR = removidas no prazo ÷ concluídas.
   As colunas são achadas pelo texto do cabeçalho, não pela posição.
   Atividade com ID que existe no cronograma vigente não guarda nome, datas nem "crítica": a aba lê do cronograma. */
import { $, esc, nf, fP, fBR } from "./util.js";
import { diaParaISO } from "./p6.js";

const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const iso = (v) => (v instanceof Date ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}` : null);
const txt = (v) => (v == null ? null : String(v).trim() || null);
export const SEMANAS = ["W-1", "W0", "W1", "W2", "W3", "W4", "W5", "W6"];

const aba = (nomes, re) => nomes.find((n) => re.test(norm(n)));
/** Abas da 6WLA, ou null se a planilha não é a da 6WLA. */
export function abasLookahead(nomes) {
  const a = [aba(nomes, /setup/), aba(nomes, /lookahead_atividades/), aba(nomes, /plano_restric/)];
  return a.every(Boolean) ? a : null;
}

function tabela(ws, XLSX, nome, COLS) {
  const L = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false });
  const h = L.findIndex((l) => l.some((c) => norm(c) === "item") && l.length > 10);
  if (h < 0) throw new Error(`6WLA: não achei o cabeçalho (Item) na aba ${nome}`);
  const col = {};
  for (const [k, t] of Object.entries(COLS)) {
    col[k] = L[h].findIndex((c) => norm(c).startsWith(t));
    if (col[k] < 0) throw new Error(`6WLA: falta a coluna "${t}" na aba ${nome}`);
  }
  return L.slice(h + 1).filter((l) => l[0] != null && l[0] !== "").map((l) => Object.fromEntries(Object.keys(COLS).map((k) => [k, l[col[k]]])));
}

const C_ATIV = { id: "coluna1", p6: "id p6", macro: "macrofrente", disc: "disciplina", nome: "atividade / pacote", resp: "last planner",
  iniB: "inicio baseline", fimB: "termino baseline", iniT: "inicio tendencia", fimT: "termino tendencia",
  semIniB: "semana inicio baseline", semFimB: "semana termino baseline", semIniT: "semana inicio tendencia", semFimT: "semana termino tendencia",
  crit: "caminho critico", prog: "programacao semanal", totR: "total restricoes", pendR: "restricoes pendentes", status: "status make-ready", fin: "finalizada" };
const C_REST = { id: "id restricao", ativId: "id 6wla", ativ: "atividade relacionada", crit: "critica", cat: "categoria", desc: "descricao do impedimento",
  acao: "acao de desimpedimento", resp: "responsavel", area: "area / empresa", follow: "follow-up", reprog: "reprog", limite: "data limite",
  comprom: "data compromissada", replan: "data replanejada", real: "data real", status: "status restricao", sem: "semana da acao", noPrazo: "removida no prazo" };

/** idsCron: Set dos IDs do cronograma vigente (ou null: guarda tudo). */
export function lerLookahead(wb, XLSX, [aSetup, aAtiv, aRest], nomeArquivo = "", idsCron = null) {
  const S = XLSX.utils.sheet_to_json(wb.Sheets[aSetup], { header: 1, raw: true, defval: null, blankrows: false });
  const semanas = [];
  let reuniao = null;
  for (const l of S) {
    const v = l.filter((c) => c != null && c !== "");
    const i = v.findIndex((c) => /data da reuni/i.test(String(c)));
    if (i >= 0 && v[i + 1] instanceof Date) reuniao = iso(v[i + 1]);
    if (SEMANAS.includes(String(v[0]).trim()) && v[2] instanceof Date) semanas.push({ w: String(v[0]).trim(), ini: iso(v[2]), fim: iso(v[3]), foco: txt(v[5]) });
  }
  if (semanas.length !== SEMANAS.length) throw new Error(`6WLA: a aba ${aSetup} deveria ter as semanas W-1 a W6 (achei ${semanas.length})`);
  reuniao ||= semanas[1].ini;

  const A = tabela(wb.Sheets[aAtiv], XLSX, aAtiv, C_ATIV);
  const R = tabela(wb.Sheets[aRest], XLSX, aRest, C_REST);
  const dentro = (a) => [a.semIniT, a.semFimT, a.semIniB, a.semFimB].some((w) => SEMANAS.includes(w));
  // só as atividades que tocam o horizonte (as outras pesam no banco e não aparecem)
  const ativ = A.filter(dentro).map((a) => {
    const x = { id: txt(a.id), p6: txt(a.p6), macro: txt(a.macro), disc: txt(a.disc), resp: txt(a.resp), prog: +a.prog > 0, pendR: +a.pendR || 0, status: txt(a.status), fin: txt(a.fin) };
    return idsCron?.has(x.p6) ? x : { ...x, nome: txt(a.nome), iniB: iso(a.iniB), fimB: iso(a.fimB), iniT: iso(a.iniT), fimT: iso(a.fimT), sem: txt(a.semIniT), crit: norm(a.crit) === "sim" };
  });

  const concl = (r) => norm(r.status) === "concluida";
  const vencida = (r) => !concl(r) && (iso(r.replan) || iso(r.comprom) || "9999") < reuniao;
  const funil = SEMANAS.map((w) => {
    const a = A.filter((x) => x.semIniT === w), r = R.filter((x) => x.sem === w);
    return { w, ativ: a.length, bloq: a.filter((x) => +x.pendR > 0).length, rest: r.length, conc: r.filter(concl).length, atras: r.filter(vencida).length };
  });
  const agrupar = (chave) => {
    const m = new Map();
    for (const r of R) {
      const k = txt(r[chave]) || "(sem)", g = m.get(k) || { nome: k, area: txt(r.area), tot: 0, conc: 0, noPrazo: 0, atras: 0 };
      g.tot++; if (concl(r)) g.conc++; if (concl(r) && norm(r.noPrazo) === "sim") g.noPrazo++; if (vencida(r)) g.atras++;
      m.set(k, g);
    }
    return [...m.values()].sort((a, b) => b.tot - a.tot);
  };
  const conc = R.filter(concl);
  const abertas = R.filter((r) => !concl(r)).map((r) => ({ id: txt(r.id), ativId: txt(r.ativId), ativ: txt(r.ativ), crit: norm(r.crit) === "sim", cat: txt(r.cat),
    desc: txt(r.desc), acao: txt(r.acao), resp: txt(r.resp), follow: txt(r.follow), reprog: +r.reprog || 0, limite: iso(r.limite),
    comprom: iso(r.comprom), replan: iso(r.replan), status: txt(r.status), sem: txt(r.sem), atras: vencida(r) }));
  return { versao: 1, arquivo: nomeArquivo, reuniao, semanas, ativ, funil, abertas, categorias: agrupar("cat"), responsaveis: agrupar("resp"),
    totais: { ativ: A.length, bloq: A.filter((x) => +x.pendR > 0).length, rest: R.length, conc: conc.length,
      noPrazo: conc.filter((r) => norm(r.noPrazo) === "sim").length, atras: R.filter(vencida).length } };
}

export const resumoLookahead = (d) => ({ arquivo: d.arquivo, reuniao: d.reuniao, abertas: d.abertas.length, irr: d.totais.conc ? d.totais.noPrazo / d.totais.conc : null });

/* ======================================================================= aba */
const card = (l, v, sub, cls = "") => `<div class="card kpi ${cls}"><span class="l">${l}</span><span class="v">${v}</span><span class="l">${sub}</span></div>`;
const n0 = (v) => nf(0).format(v ?? 0);
const pct = (a, b) => (b ? fP(a / b, 0) : "—");
function pill(s, atras) {
  const n = norm(s);
  const cls = atras || /bloquead/.test(n) ? "bad" : /tratamento|replanejad/.test(n) ? "aten" : /liberada|sem restri|concluid|no prazo/.test(n) ? "ok" : "bas";
  return s ? `<span class="pill ${cls}">${esc(atras ? "Vencida" : s)}</span>` : "";
}

// o que cada semana do horizonte significa no Last Planner (no lugar do "Foco Operacional" da planilha)
const ETAPA = { "W-1": "Semana passada: o que foi cumprido", W0: "Semana atual: em execução", W1: "Próxima semana: tudo tem de estar liberado",
  W2: "Últimas liberações antes de entrar na programação", W3: "Materiais, equipamentos e equipes garantidos", W4: "Aprovações e contratações encaminhadas",
  W5: "Projetos e compras em andamento", W6: "Entrada no horizonte: mapear as restrições" };
const lista = (xs) => (xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " e " + xs.at(-1));

/** ctx: { doc, cron (fonte do cronograma vigente ou null), semana (filtro da lista: "todas" ou W-1…W6), aoFiltrar(w) } */
export function desenharLookahead({ doc: d, cron, semana = "todas", aoFiltrar }) {
  const T = d.totais, W = Object.fromEntries(d.semanas.map((s) => [s.w, s]));
  const hor = d.funil.filter((f) => f.w !== "W-1"), ativH = hor.reduce((s, f) => s + f.ativ, 0), bloqH = hor.reduce((s, f) => s + f.bloq, 0);
  const crit = d.abertas.filter((r) => r.crit).length, repl = d.abertas.filter((r) => /replanejad/.test(norm(r.status))).length;
  $("#wFonte").textContent = `Reunião de ${fBR(d.reuniao)} · horizonte de ${fBR(W.W1.ini)} a ${fBR(W.W6.fim)}`;
  const F = Object.fromEntries(d.funil.map((f) => [f.w, f])), prox = ["W1", "W2"].map((w) => F[w]);
  const proxA = prox[0].ativ + prox[1].ativ, proxB = prox[0].bloq + prox[1].bloq, irr = T.conc ? T.noPrazo / T.conc : null;
  $("#wKpis").innerHTML = card("Próximas 2 semanas", n0(proxA), proxB ? `atividades · <b class="neg">${n0(proxB)} ainda bloqueadas</b>` : "atividades · todas liberadas", proxB ? "neg" : "pos")
    + card("Horizonte W0 a W6", n0(ativH), `atividades · ${n0(bloqH)} bloqueadas (${pct(ativH - bloqH, ativH)} liberadas)`)
    + card("Restrições abertas", n0(d.abertas.length), `${n0(crit)} em atividades críticas${T.atras ? ` · <b class="neg">${n0(T.atras)} vencidas</b>` : " · nenhuma vencida"}`)
    + card("IRR acumulado", pct(T.noPrazo, T.conc), `removidas no prazo · meta 85%`, irr != null && irr < 0.85 ? "neg" : "pos");

  // resumo gerencial: poucas frases, do mais urgente ao mais geral
  const pontos = [];
  const r12 = d.abertas.filter((r) => ["W1", "W2"].includes(r.sem)), a12 = [...new Set(r12.map((r) => r.ativ).filter(Boolean))];
  pontos.push((proxB ? `<b>${n0(proxB)} ${proxB > 1 ? "atividades" : "atividade"} das próximas duas semanas ${proxB > 1 ? "ainda estão bloqueadas" : "ainda está bloqueada"}.</b>`
    : "<b>As atividades das próximas duas semanas estão liberadas.</b>")
    + (r12.length ? ` Há ${n0(r12.length)} ${r12.length > 1 ? "restrições" : "restrição"} para remover nesse prazo, em ${a12.length > 3 ? a12.slice(0, 3).map(esc).join(", ") + ` e mais ${a12.length - 3} atividades` : lista(a12.map(esc))}.` : ""));
  const urg = [...d.abertas].filter((r) => r.crit).sort((a, b) => String(a.replan || a.comprom).localeCompare(String(b.replan || b.comprom)))
    .filter((r, i, a) => a.findIndex((x) => x.desc === r.desc && x.resp === r.resp) === i).slice(0, 3);   // a mesma restrição costuma se repetir por atividade
  if (urg.length) pontos.push(`<b>${n0(crit)} restrições abertas em atividades críticas.</b> As de prazo mais próximo: `
    + urg.map((r) => `${esc(r.desc || r.id)} (${esc(r.resp || "sem responsável")}, ${fBR(r.replan || r.comprom)})`).join("; ") + ".");
  const cat = [...d.categorias].sort((a, b) => (b.tot - b.conc) - (a.tot - a.conc))[0], resp = [...d.responsaveis].sort((a, b) => (b.tot - b.conc) - (a.tot - a.conc))[0];
  if (cat && cat.tot > cat.conc) pontos.push(`<b>Maior gargalo:</b> ${esc(cat.nome)}, com ${n0(cat.tot - cat.conc)} das ${n0(d.abertas.length)} restrições abertas; quem mais concentra é ${esc(resp.nome)} (${n0(resp.tot - resp.conc)}).`);
  const rep2 = d.abertas.filter((r) => r.reprog >= 2).length;
  if (repl) pontos.push(`<b>${n0(repl)} restrições já foram replanejadas</b>${rep2 ? `, ${n0(rep2)} delas duas vezes ou mais` : ""}.`);
  if (irr != null) pontos.push(irr < 0.85 ? `<b>IRR de ${pct(T.noPrazo, T.conc)}, abaixo da meta de 85%:</b> ${n0(T.conc - T.noPrazo)} restrições foram removidas depois da data compromissada.`
    : `<b>IRR de ${pct(T.noPrazo, T.conc)}</b>, dentro da meta de 85%.`);
  $("#wResumo").innerHTML = pontos.map((p) => `<li>${p}</li>`).join("");

  $("#wFunil").innerHTML = `<thead><tr><th>Semana</th><th>Período</th><th>Etapa</th><th class="num">Atividades</th><th class="num">Bloqueadas</th>
    <th class="num">Restrições abertas</th><th class="num">Liberadas</th></tr></thead><tbody>`
    + d.funil.map((f) => `<tr${f.w === "W0" ? ' class="sel"' : ""}><td><b>${f.w}</b></td><td>${fBR(W[f.w].ini)} a ${fBR(W[f.w].fim)}</td><td class="quebra">${ETAPA[f.w]}</td>
      <td class="num">${n0(f.ativ)}</td><td class="num">${f.bloq ? `<b class="neg">${n0(f.bloq)}</b>` : "0"}</td>
      <td class="num">${f.rest - f.conc ? n0(f.rest - f.conc) : "0"}${f.atras ? ` <b class="neg">(${n0(f.atras)} ${f.atras === 1 ? "vencida" : "vencidas"})</b>` : ""}</td><td class="num">${pct(f.ativ - f.bloq, f.ativ)}</td></tr>`).join("") + "</tbody>";

  const linhas = (L, area) => L.map((g) => `<tr><td>${esc(g.nome)}</td>${area ? `<td class="muted">${esc(g.area || "")}</td>` : ""}<td class="num">${n0(g.tot)}</td>
    <td class="num">${n0(g.conc)}</td><td class="num">${n0(g.tot - g.conc)}</td><td class="num">${g.atras ? `<b class="neg">${n0(g.atras)}</b>` : "0"}</td>
    <td class="num">${pct(g.noPrazo, g.conc)}</td></tr>`).join("");
  const cab = (n, area) => `<thead><tr><th>${n}</th>${area ? "<th>Área</th>" : ""}<th class="num">Total</th><th class="num">Concl.</th><th class="num">Abertas</th><th class="num">Vencidas</th><th class="num">IRR</th></tr></thead>`;
  $("#wCat").innerHTML = cab("Categoria") + `<tbody>${linhas(d.categorias)}</tbody>`;
  $("#wResp").innerHTML = cab("Responsável", true) + `<tbody>${linhas(d.responsaveis, true)}</tbody>`;

  const ord = (r) => SEMANAS.indexOf(r.sem) < 0 ? 99 : SEMANAS.indexOf(r.sem);
  const rs = [...d.abertas].sort((a, b) => b.atras - a.atras || b.crit - a.crit || ord(a) - ord(b) || String(a.replan || a.comprom).localeCompare(String(b.replan || b.comprom)));
  $("#wAbertasN").textContent = `${n0(rs.length)} abertas · vencidas e críticas primeiro`;
  $("#wAbertas").innerHTML = `<thead><tr><th>Restrição</th><th>Atividade</th><th>Impedimento / ação</th><th>Responsável</th><th>Semana</th><th>Prazo</th><th>Situação</th></tr></thead><tbody>`
    + rs.map((r) => `<tr><td class="quebra estreita"><b>${esc(r.id)}</b><br><span class="muted">${esc(r.cat || "")}</span></td>
      <td class="quebra">${r.crit ? '<span class="pill bad" title="Caminho crítico">crítica</span> ' : ""}${esc(r.ativ || "")}<br><span class="muted">${esc(r.ativId || "")}</span></td>
      <td class="quebra larga">${esc(r.desc || "")}${r.acao ? `<br><span class="muted">→ ${esc(r.acao)}</span>` : ""}${r.follow ? `<br><span class="muted">${esc(r.follow)}</span>` : ""}</td>
      <td class="quebra estreita">${esc(r.resp || "")}</td><td>${esc(r.sem || "")}</td>
      <td>${r.replan ? `${fBR(r.replan)}<br><span class="muted">compr. ${fBR(r.comprom)}${r.reprog ? ` · ${r.reprog}× reprog.` : ""}</span>` : fBR(r.comprom)}</td>
      <td>${pill(r.status, r.atras)}</td></tr>`).join("") + "</tbody>";

  const sel = $("#wSemana");
  sel.innerHTML = `<option value="todas">W0 a W6</option>` + SEMANAS.map((w) => `<option value="${w}">${w} · ${fBR(W[w].ini)}</option>`).join("");
  sel.value = semana; sel.onchange = () => aoFiltrar(sel.value);
  // atividades ligadas ao cronograma: nome, datas e "crítica" do cronograma vigente; a semana sai do início de tendência
  const C = cron?.C, porId = new Map((cron?.ativ || []).map((x) => [x[C.id], x]));
  const semDe = (i) => !i ? null : d.semanas.find((s) => i >= s.ini && i <= s.fim)?.w || (i < d.semanas[0].ini ? "Antes" : "Depois");
  const ativ = d.ativ.map((a) => {
    if (a.nome != null) return a;
    const x = porId.get(a.p6);
    if (!x) return { ...a, nome: `${a.p6} (fora do cronograma vigente)` };
    const iniT = diaParaISO(x[C.ini]);
    return { ...a, nome: x[C.nome], iniT, fimT: diaParaISO(x[C.fim]), iniB: diaParaISO(x[C.blIni]), fimB: diaParaISO(x[C.blFim]), sem: semDe(iniT), crit: !!x[C.critica] };
  });
  const as = ativ.filter((a) => (semana === "todas" ? SEMANAS.slice(1).includes(a.sem) : a.sem === semana))
    .sort((a, b) => (a.iniT || "").localeCompare(b.iniT || "") || (a.nome || "").localeCompare(b.nome || ""));
  $("#wAtivN").textContent = `${n0(as.length)} atividades pelo início de tendência`;
  $("#wAtiv").innerHTML = `<thead><tr><th>Atividade</th><th>Frente</th><th>Responsável</th><th>Início</th><th>Término</th><th class="num">Restr.</th><th>Make-ready</th></tr></thead><tbody>`
    + as.map((a) => `<tr><td class="quebra">${a.crit ? '<span class="pill bad" title="Caminho crítico">crítica</span> ' : ""}${esc(a.nome || "")}<br><span class="muted">${esc([a.id, a.p6].filter(Boolean).join(" · "))}${a.prog ? " · na programação" : ""}</span></td>
      <td class="quebra estreita">${esc(a.macro || "")}<br><span class="muted">${esc(a.disc || "")}</span></td><td class="quebra estreita">${esc(a.resp || "")}</td>
      <td>${fBR(a.iniT)}${a.iniB && a.iniB !== a.iniT ? `<br><span class="muted">LB ${fBR(a.iniB)}</span>` : ""}</td>
      <td>${fBR(a.fimT)}${a.fimB && a.fimB !== a.fimT ? `<br><span class="muted">LB ${fBR(a.fimB)}</span>` : ""}</td>
      <td class="num">${a.pendR ? `<b class="neg">${a.pendR}</b>` : "—"}</td><td>${pill(a.status)}</td></tr>`).join("") + "</tbody>";
}
