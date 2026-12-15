/* Painel Gerencial — telas.
   Painel: KPIs da semana, curva S (previsto x realizado x tendência), avanço semanal, avanço por EAP
   (no formato do relatório OPR: peso, mês anterior, semana, acumulado, peso x desvio), marcos e as
   atividades que mais pesam no desvio. Tudo sai do RETRATO da semana escolhida (firebase/gerencial.js).
   Programação e 4 meses: js/visoes.js.
   Fechar semana: lê os CSV do P6 e a planilha da programação semanal no navegador (js/p6.js,
   js/programacao.js), calcula o retrato (js/calculos.js), mostra para conferir e publica. */
import { identificar, montarCronograma, NOMES_TIPO, isoParaDia, limitesSemana } from "./p6.js";
import { calcularRetrato, acumAte } from "./calculos.js";
import { linhas, colunas, legenda } from "./graficos.js";
import { lerProgramacao } from "./programacao.js";
import { ehMedicao, ABAS_MEDICAO, lerMedicao, resumoMedicao } from "./medicao.js";
import { ehApropriacao, lerApropriacao, lerHistograma } from "./efetivo.js";
import { desenharProgramacao, desenharJanela, ligarJanela } from "./visoes.js";
import { desenharFinanceiro, desenharEfetivo } from "./visoes2.js";

import { $, DIA, esc, nf, fP, fPP, fRel, fData, fDataC, fMes, fBR, fMesC, fMi, COR } from "./util.js";

const ST = { G: null, indice: null, retrato: null, cache: new Map(), grupo: "", abertos: new Set(), grupoMarcos: null,
  progs: new Map(), prog: null, aba: "painel", docs: new Map() };
const ABAS = ["painel", "prog", "meses", "fin", "efetivo", "fechar"];

/* ======================================================================= início */
export async function iniciar({ G, indice }) {
  ST.G = G; ST.indice = indice;
  // abas
  document.querySelectorAll("#nav button").forEach((b) => b.onclick = () => abrirAba(b.dataset.tab));
  $("#selSemana").onchange = (e) => carregarSemana(e.target.value);
  $("#selProg").onchange = (e) => carregarProgramacao(e.target.value);
  ligarJanela(() => ST.retrato && desenharJanela({ retrato: ST.retrato }));
  $("#selBm").onchange = (e) => abrirFinanceiro(e.target.value);
  $("#selEfMes").onchange = (e) => abrirEfetivo(e.target.value);
  const redesenhar = () => { if (ST.aba === "fin") abrirFinanceiro(); if (ST.aba === "efetivo") abrirEfetivo(); };
  let t3; new ResizeObserver(() => { clearTimeout(t3); t3 = setTimeout(redesenhar, 150); }).observe($("#main"));
  addEventListener("tema", redesenhar);
  $("#selGrupo").onchange = (e) => { ST.grupo = e.target.value; desenharCurvas(); };
  $("#selMarcos").onchange = (e) => { ST.grupoMarcos = e.target.value; desenharMarcos(); };
  let t; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(desenharCurvas, 120); }).observe($("#gCurva"));
  let t2; new ResizeObserver(() => { clearTimeout(t2); t2 = setTimeout(() => ST.aba === "prog" && ST.prog && desenharProg(), 120); }).observe($("#gPpc"));
  addEventListener("tema", () => desenharCurvas());
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => desenharCurvas());
  montarFechar();
  preencherSemanas();
  if (indice?.ultimo) await carregarSemana(indice.ultimo);
  else { $("#vazio").hidden = false; $("#painel").hidden = true; $("#fonte").textContent = "Nenhuma semana publicada"; }
  const aba = location.hash.slice(1);
  if (ABAS.includes(aba) && aba !== "painel") abrirAba(aba);
}

function abrirAba(id) {
  document.querySelectorAll("#nav button").forEach((b) => b.classList.toggle("on", b.dataset.tab === id));
  document.querySelectorAll(".tab").forEach((s) => s.classList.toggle("on", s.id === "tab-" + id));
  history.replaceState(null, "", location.pathname + location.search + (id === "painel" ? "" : "#" + id));
  ST.aba = id;
  if (id === "painel") desenharCurvas();
  if (id === "prog") abrirProgramacao();
  if (id === "meses") ST.retrato ? desenharJanela({ retrato: ST.retrato }) : ($("#jAviso").hidden = false);
  if (id === "fin") abrirFinanceiro();
  if (id === "efetivo") abrirEfetivo();
}

/* ======================================================================= financeiro e efetivo */
async function lerDoc(col, id) {
  const k = col + "/" + id;
  if (!ST.docs.has(k)) ST.docs.set(k, await ST.G.lerDocumento(col, id));
  return ST.docs.get(k);
}
// A medição mais recente traz no quadro todos os BMs anteriores: o seletor lista os BMs dela.
// BM da semana = o último com competência até o mês do corte.
async function abrirFinanceiro(comp) {
  const ultComp = Object.keys(ST.indice?.medicoes || {}).sort().at(-1);
  const bm = ultComp ? await lerDoc("medicoes", ultComp) : null;
  const I = bm ? Object.fromEntries(bm.campos.map((c, i) => [c, i])) : {};
  const bms = bm ? bm.quadro.filter((l) => l[I.n] > 0).map((l) => ({ n: l[I.n], comp: l[I.comp] })).reverse() : [];
  $("#selBm").innerHTML = bms.map((b) => `<option value="${b.comp}">BM ${b.n} · ${fMesC(b.comp)}</option>`).join("");
  $("#selBmRot").hidden = !bms.length;
  if (!bm) return desenharFinanceiro({ retrato: ST.retrato, bm: null });
  const alvo = comp ?? (bms.some((b) => b.comp === ST.compBm) ? ST.compBm : (bms.find((b) => !ST.retrato || b.comp <= ST.retrato.corte.slice(0, 7)) || bms[0]).comp);
  ST.compBm = alvo; $("#selBm").value = alvo;
  desenharFinanceiro({ retrato: ST.retrato, bm, comp: alvo });
}
async function abrirEfetivo(mes) {
  const [ap, hist] = await Promise.all([ST.indice?.efetivo?.apropriacao ? lerDoc("efetivo", "apropriacao") : null, ST.indice?.efetivo?.histograma ? lerDoc("efetivo", "histograma") : null]);
  const ms = ap ? Object.keys(ap.meses).sort().reverse() : [];
  $("#selEfMes").innerHTML = ms.map((m) => `<option value="${m}">${fMesC(m)}</option>`).join("");
  $("#selEfRot").hidden = !ms.length;
  const alvo = mes ?? (ms.includes(ST.mesEf) ? ST.mesEf : ms.find((m) => !ST.retrato || m <= ST.retrato.corte.slice(0, 7)) ?? ms[0]);
  ST.mesEf = alvo; if (alvo) $("#selEfMes").value = alvo;
  desenharEfetivo({ ap, hist, mes: alvo });
}

function preencherSemanas() {
  const sem = Object.entries(ST.indice?.semanas || {}).sort((a, b) => b[0].localeCompare(a[0]));
  $("#selSemana").innerHTML = sem.map(([c, s]) => `<option value="${c}">S${s.semana} · corte ${fBR(c)}</option>`).join("");
  if (ST.retrato) $("#selSemana").value = ST.retrato.corte;
  $("#selSemanaRot").hidden = !sem.length;
  // tabela da aba Fechar semana
  $("#fSemanas").innerHTML = sem.length ? `<thead><tr><th>Semana</th><th>Corte</th><th class="num">LB acum.</th><th class="num">Real acum.</th><th class="num">Desvio</th><th class="num">SPI</th><th>Projeto P6</th><th>Publicado por</th><th></th></tr></thead><tbody>`
    + sem.map(([c, s]) => `<tr><td>S${s.semana}</td><td>${fBR(c)}</td><td class="num">${fP(s.lbAcum)}</td><td class="num">${fP(s.realAcum)}</td><td class="num">${fPP(s.desvAcum)}</td><td class="num">${s.spi == null ? "—" : nf(2).format(s.spi)}</td><td class="muted">${esc(s.projeto)}</td><td class="muted">${esc(s.por || "")}</td><td><button class="btn sec sm" data-rem="${c}">Remover</button></td></tr>`).join("") + "</tbody>"
    : `<tbody><tr><td class="muted">Nenhuma ainda.</td></tr></tbody>`;
  listarProgramacoes();
  listarDocumentos();
  $("#fSemanas").querySelectorAll("[data-rem]").forEach((b) => b.onclick = async () => {
    const c = b.dataset.rem;
    if (!confirm(`Remover o retrato da semana com corte em ${fBR(c)}? O cronograma vigente não muda.`)) return;
    b.disabled = true;
    try { await ST.G.removerRetrato(c); ST.cache.delete(c); ST.indice = await ST.G.lerIndice(); preencherSemanas();
      if (ST.retrato?.corte === c) { if (ST.indice?.ultimo) await carregarSemana(ST.indice.ultimo); else location.reload(); } }
    catch (e) { alert("Não foi possível remover: " + (e.message || e)); b.disabled = false; }
  });
}

async function carregarSemana(corte) {
  let r = ST.cache.get(corte);
  if (!r) { r = await ST.G.lerRetrato(corte); if (!r) return; ST.cache.set(corte, r); }
  ST.retrato = r;
  $("#selSemana").value = corte;
  $("#vazio").hidden = true; $("#painel").hidden = false;
  desenharPainel();
  if (ST.aba === "meses") desenharJanela({ retrato: r });
  if (ST.aba === "prog") { ST.prog = null; abrirProgramacao(); }
  if (ST.aba === "fin") { ST.compBm = null; abrirFinanceiro(); }
  if (ST.aba === "efetivo") { ST.mesEf = null; abrirEfetivo(); }
}

/* ======================================================================= programação */
// programação "da semana" do retrato = a que começa no dia do corte (a semana que se abre)
function abrirProgramacao() {
  const lista = Object.keys(ST.indice?.programacoes || {}).sort().reverse();
  $("#pVazio").hidden = !!lista.length; $("#pConteudo").hidden = !lista.length;
  if (!lista.length) return;
  $("#selProg").innerHTML = lista.map((i) => { const p = ST.indice.programacoes[i];
    return `<option value="${i}">${p.numero ? "S" + p.numero + " · " : ""}${fBR(i)} a ${fBR(p.fim)}</option>`; }).join("");
  const alvo = ST.prog?.inicio && lista.includes(ST.prog.inicio) ? ST.prog.inicio
    : lista.find((i) => ST.retrato && i <= ST.retrato.corte) ?? lista[lista.length - 1];
  carregarProgramacao(alvo);
}
async function carregarProgramacao(inicio) {
  $("#selProg").value = inicio;
  let p = ST.progs.get(inicio);
  if (!p) { p = await ST.G.lerProgramacao(inicio); if (!p) return; ST.progs.set(inicio, p); }
  ST.prog = p;
  desenharProg();
}
const desenharProg = () => desenharProgramacao({ prog: ST.prog, indice: ST.indice, retrato: ST.retrato });

function listarDocumentos() {
  const ms = Object.entries(ST.indice?.medicoes || {}).sort((a, b) => b[0].localeCompare(a[0]));
  const ef = ST.indice?.efetivo || {};
  const linhas = [
    ...ms.map(([c, m]) => [`BM ${m.numero}`, `competência ${fMesC(c)} · medido ${fMi(m.servicos)} · acumulado ${fP(m.pct)}`, m.arquivo, m.por, "medicoes", c, "medicoes", c]),
    ef.apropriacao && ["Apropriação diária", `${ef.apropriacao.dias} dias até ${fBR(ef.apropriacao.ultimoDia)}`, ef.apropriacao.arquivo, ef.apropriacao.por, "efetivo", "apropriacao", "efetivo", "apropriacao"],
    ef.histograma && ["Histograma previsto", ef.histograma.fonte, ef.histograma.arquivo, ef.histograma.por, "efetivo", "histograma", "efetivo", "histograma"],
  ].filter(Boolean);
  $("#fDocs").innerHTML = linhas.length ? `<thead><tr><th>Documento</th><th>Conteúdo</th><th>Arquivo</th><th>Publicado por</th><th></th></tr></thead><tbody>`
    + linhas.map((l, i) => `<tr><td>${esc(l[0])}</td><td>${esc(l[1])}</td><td class="muted">${esc(l[2] || "")}</td><td class="muted">${esc(l[3] || "")}</td><td><button class="btn sec sm" data-remd="${i}">Remover</button></td></tr>`).join("") + "</tbody>"
    : `<tbody><tr><td class="muted">Nenhum ainda.</td></tr></tbody>`;
  $("#fDocs").querySelectorAll("[data-remd]").forEach((b) => b.onclick = async () => {
    const l = linhas[+b.dataset.remd];
    if (!confirm(`Remover ${l[0]} (${l[1]})?`)) return;
    b.disabled = true;
    try { await ST.G.removerDocumento(l[4], l[5], { chave: l[6], sub: l[7] }); ST.docs.delete(l[4] + "/" + l[5]); ST.indice = await ST.G.lerIndice(); preencherSemanas(); }
    catch (e) { alert("Não foi possível remover: " + (e.message || e)); b.disabled = false; }
  });
}

function listarProgramacoes() {
  const ps = Object.entries(ST.indice?.programacoes || {}).sort((a, b) => b[0].localeCompare(a[0]));
  $("#fProgs").innerHTML = ps.length ? `<thead><tr><th>Programação</th><th>Período</th><th class="num">Atividades</th><th class="num">Concluídas</th><th class="num">PPC</th><th>Arquivo</th><th>Publicado por</th><th></th></tr></thead><tbody>`
    + ps.map(([i, p]) => `<tr><td>${p.numero ? "S" + p.numero : "—"}</td><td>${fBR(i)} a ${fBR(p.fim)}</td><td class="num">${p.programadas}</td>
      <td class="num">${p.ppc == null ? "—" : `${p.concluidas} S · ${p.nao} N`}</td><td class="num">${p.ppc == null ? "não apurado" : fP(p.ppc, 0)}</td>
      <td class="muted">${esc(p.arquivo || "")}</td><td class="muted">${esc(p.por || "")}</td><td><button class="btn sec sm" data-remp="${i}">Remover</button></td></tr>`).join("") + "</tbody>"
    : `<tbody><tr><td class="muted">Nenhuma ainda.</td></tr></tbody>`;
  $("#fProgs").querySelectorAll("[data-remp]").forEach((b) => b.onclick = async () => {
    const i = b.dataset.remp;
    if (!confirm(`Remover a programação de ${fBR(i)}?`)) return;
    b.disabled = true;
    try { await ST.G.removerProgramacao(i); ST.progs.delete(i); if (ST.prog?.inicio === i) ST.prog = null; ST.indice = await ST.G.lerIndice(); preencherSemanas(); }
    catch (e) { alert("Não foi possível remover: " + (e.message || e)); b.disabled = false; }
  });
}

/* ======================================================================= painel */
// semana i = rotulada pelo domingo s0 + 7i; os limites seguem o calendário do Power BI (p6.js: semanaDe)
const semIni = (r, i) => limitesSemana(isoParaDia(r.s0) + 7 * i)[0];
const semFim = (r, i) => limitesSemana(isoParaDia(r.s0) + 7 * i)[1];
const soma = (a) => a.reduce((s, v) => s + (v || 0), 0);

/** Métricas de um grupo da EAP no retrato (percentuais do próprio grupo). */
function metricas(r, g) {
  const ref = r.semana - 1, P = soma(g.prev);
  if (!P) return null;
  // mês anterior: última semana que termina antes do 1º dia do mês da semana de referência
  const fimRef = semFim(r, ref), d = new Date(fimRef * DIA);
  const ini1 = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / DIA;
  let m = ref; while (m >= 0 && semFim(r, m) >= ini1) m--;
  const rel = (re, pr) => (pr > 1e-9 ? re / pr - 1 : null);
  const o = {
    P, peso: P / r.pesoTotal,
    mesReal: acumAte(g.real, m) / P, mesPrev: acumAte(g.prev, m) / P, mesFim: m >= 0 ? semFim(r, m) : null,
    semPrev: (g.prev[ref] || 0) / P, semReal: (g.real[ref] || 0) / P,
    acPrev: acumAte(g.prev, ref) / P, acReal: acumAte(g.real, ref) / P,
  };
  o.mesDesv = rel(o.mesReal, o.mesPrev); o.semDesv = rel(o.semReal, o.semPrev); o.acDesv = rel(o.acReal, o.acPrev);
  o.pesoDesv = o.acDesv == null ? null : o.peso * o.acDesv;
  return o;
}

/** Farol: cor + ícone + texto (nunca só a cor). */
function farol(v) {
  if (v == null) return `<span class="farol neutro" title="sem previsto até aqui">–</span>`;
  if (v >= -0.005) return `<span class="farol bom" title="no previsto ou acima">✓</span>`;
  if (v >= -0.10) return `<span class="farol atencao" title="até 10% abaixo do previsto">!</span>`;
  return `<span class="farol critico" title="mais de 10% abaixo do previsto">✕</span>`;
}

function desenharPainel() {
  const r = ST.retrato, k = r.kpis, ref = r.semana - 1;
  $("#fonte").textContent = `${r.projeto.nome} · corte ${fBR(r.corte)} · semana ${r.semana} (${fDataC(semIni(r, ref))} a ${fData(semFim(r, ref))}) · LB: ${r.projeto.baseline || "—"}`;

  // KPIs
  const atraso = Number.isFinite(k.terminoTend) && Number.isFinite(k.terminoBL) ? k.terminoTend - k.terminoBL : null;
  const card = (l, v, sub, cls = "") => `<div class="card kpi ${cls}"><span class="l">${l}</span><span class="v">${v}</span><span class="l">${sub}</span></div>`;
  const sinal = (v) => (v == null ? "" : v < -1e-9 ? "neg" : "pos");
  $("#kpis").innerHTML = [
    card(`LB acumulada até S${r.semana}`, fP(k.lbAcum), "linha de base"),
    card(`Realizado acumulado até S${r.semana}`, fP(k.realAcum), `SPI ${k.spi == null ? "—" : nf(2).format(k.spi)}`),
    card("Desvio acumulado", fPP(k.desvAcum), `${fRel(k.lbAcum ? k.realAcum / k.lbAcum - 1 : null)} relativo`, sinal(k.desvAcum)),
    card(`LB semanal (S${r.semana})`, fP(k.lbSem), "previsto na semana"),
    card(`Realizado semanal (S${r.semana})`, fP(k.realSem), `desvio ${fPP(k.desvSem)}`, sinal(k.desvSem)),
    card("Término (tendência)", fData(k.terminoTend), atraso == null ? "" : `LB ${fData(k.terminoBL)} · ${atraso > 0 ? "+" + atraso + " dias" : atraso < 0 ? atraso + " dias" : "no prazo"}`, atraso > 0 ? "neg" : ""),
    card("Atividades", `${nf(0).format(k.contagem.concluidas)} / ${nf(0).format(k.contagem.total)}`,
      `${k.contagem.andamento} em andamento · ${k.contagem.atrasadasFim} com término da LB vencido`),
  ].join("");

  // recorte da curva: contrato + EAP nível 1 e 2
  const opts = r.grupos.filter((g) => g.nivel <= 2 && soma(g.prev) > 0);
  if (!opts.some((g) => g.path === ST.grupo)) ST.grupo = "";
  $("#selGrupo").innerHTML = opts.map((g) => `<option value="${esc(g.path)}">${g.nivel === 2 ? "  └ " : ""}${esc(g.nome)}</option>`).join("");
  $("#selGrupo").value = ST.grupo;

  desenharCurvas();
  desenharEap();
  // grupos de marcos
  const gm = [...new Set(r.marcos.map((m) => m.grupo))];
  if (!gm.includes(ST.grupoMarcos)) ST.grupoMarcos = gm[0] ?? null;
  $("#selMarcos").innerHTML = gm.map((g) => `<option>${esc(g)}</option>`).join("") + `<option value="*">Todos</option>`;
  $("#selMarcos").value = ST.grupoMarcos ?? "*";
  desenharMarcos();
  desenharImpacto();
}

function desenharCurvas() {
  const r = ST.retrato;
  if (!r || $("#tab-painel").classList.contains("on") === false) return;
  const g = r.grupos.find((x) => x.path === ST.grupo) || r.grupos[0];
  const P = soma(g.prev), ref = r.semana - 1, c = COR();
  $("#tCurva").textContent = `Curva de avanço físico — ${g.nome}`;
  const ac = (a, ate) => { let s = 0; return Array.from({ length: r.nSem }, (_, i) => (i > ate ? null : (s += a[i] || 0) / P)); };
  const prev = ac(g.prev, r.nSem), real = ac(g.real, ref);
  const tendT = ac(g.tend, r.nSem).map((v, i) => (i < ref ? null : v));   // tendência a partir do corte
  const series = [
    { nome: "Previsto (LB)", cor: c.prev, vals: prev },
    { nome: "Realizado", cor: c.real, vals: real },
    { nome: "Tendência", cor: c.tend, vals: tendT, tracejado: true },
  ];
  legenda($("#legCurva"), series);
  // marcas de mês no eixo X (uma a cada 1, 2 ou 3 meses, conforme a largura)
  const W = $("#gCurva").clientWidth || 900, meses = [];
  for (let i = 0; i < r.nSem; i++) { const d = new Date(semIni(r, i) * DIA); if (d.getUTCDate() <= 7) meses.push(i); }
  const passo = Math.max(1, Math.ceil(meses.length / Math.max(4, Math.floor(W / 70))));
  linhas($("#gCurva"), {
    n: r.nSem, series, yMax: 1, fmtY: (v) => fP(v, v >= 0.995 || v === 0 ? 0 : 1),
    ticks: meses.filter((_, j) => j % passo === 0).map((i) => ({ i, rot: fMes(semIni(r, i)) })),
    rotX: (i) => `S${i + 1} · ${fDataC(semIni(r, i))} a ${fData(semFim(r, i))}`,
    marcaI: ref, marcaRot: `S${r.semana}`,
  });

  // avanço semanal: 12 semanas fechadas + 4 à frente (previsto)
  const i0 = Math.max(0, ref - 11), i1 = Math.min(r.nSem - 1, ref + 4);
  const cats = [], vp = [], vr = [];
  for (let i = i0; i <= i1; i++) {
    cats.push({ rot: `S${i + 1}`, sub: fDataC(semIni(r, i)), dica: `S${i + 1} · ${fDataC(semIni(r, i))} a ${fData(semFim(r, i))}` });
    vp.push((g.prev[i] || 0) / P); vr.push(i <= ref ? (g.real[i] || 0) / P : null);
  }
  const sS = [{ nome: "Previsto (LB)", cor: c.prev, vals: vp, barra: true }, { nome: "Realizado", cor: c.real, vals: vr, barra: true }];
  $("#tSemanal").textContent = `S${i0 + 1} a S${i1 + 1} · % do ${g.path ? "grupo" : "contrato"} por semana`;
  legenda($("#legSemanal"), sS);
  colunas($("#gSemanal"), { cats, series: sS, fmtY: (v) => fP(v, v === 0 ? 0 : 2), marcaCat: ref - i0 });
}

function desenharEap() {
  const r = ST.retrato;
  const gs = r.grupos.filter((g) => soma(g.prev) > 0);
  const filhos = (p) => gs.filter((g) => g.nivel === (p ? p.split(",").length + 1 : 1) && (p === "" || g.path.startsWith(p + ",")));
  const linhaHtml = (g) => {
    const m = metricas(r, g); if (!m) return "";
    const temFilhos = g.nivel > 0 && g.nivel < 3 && filhos(g.path).length > 0, aberto = ST.abertos.has(g.path);
    const nome = `<span class="nivel" style="--n:${g.nivel}">${temFilhos ? `<b class="seta">${aberto ? "▾" : "▸"}</b>` : `<b class="seta"></b>`}${esc(g.nome)}</span>`;
    let h = `<tr class="${g.nivel === 0 ? "total" : ""}${temFilhos ? " click" : ""}" data-p="${esc(g.path)}">
      <td>${nome}</td><td class="num">${fP(m.peso)}</td>
      <td class="num">${fP(m.mesReal)}</td><td class="num">${fRel(m.mesDesv)}</td>
      <td class="num sep">${fP(m.semPrev)}</td><td class="num">${fP(m.semReal)}</td><td class="num">${farol(m.semDesv)} ${fRel(m.semDesv)}</td>
      <td class="num sep">${fP(m.acPrev)}</td><td class="num">${fP(m.acReal)}</td><td class="num">${farol(m.acDesv)} ${fRel(m.acDesv)}</td>
      <td class="num sep">${fRel(m.pesoDesv)}</td></tr>`;
    if (aberto || g.nivel === 0) for (const f of filhos(g.path)) h += linhaHtml(f);
    return h;
  };
  const m0 = metricas(r, r.grupos[0]);
  $("#tEap").innerHTML = `<thead>
    <tr><th rowspan="2">EAP</th><th rowspan="2" class="num">Peso</th><th colspan="2" class="c">Mês anterior (acum.)${m0?.mesFim ? ` · até ${fDataC(m0.mesFim)}` : ""}</th>
      <th colspan="3" class="c sep">Semana S${r.semana}</th><th colspan="3" class="c sep">Acumulado até S${r.semana}</th><th rowspan="2" class="num sep" title="peso do grupo × desvio relativo acumulado">Peso × desvio</th></tr>
    <tr><th class="num">Realizado</th><th class="num">Desvio</th><th class="num sep">Previsto</th><th class="num">Realizado</th><th class="num">Desv. rel.</th>
      <th class="num sep">Previsto</th><th class="num">Realizado</th><th class="num">Desv. rel.</th></tr></thead><tbody>${linhaHtml(r.grupos[0])}</tbody>`;
  $("#tEap").querySelectorAll("tr.click").forEach((tr) => tr.onclick = () => {
    const p = tr.dataset.p; if (!p) return;
    ST.abertos.has(p) ? ST.abertos.delete(p) : ST.abertos.add(p);
    desenharEap();
  });
}

function desenharMarcos() {
  const r = ST.retrato, dd = isoParaDia(r.corte);
  const lista = r.marcos.filter((m) => ST.grupoMarcos === "*" || m.grupo === ST.grupoMarcos);
  const sit = (m) => {
    if (m.status === 2) { const d = m.realFim != null && m.blFim != null ? m.realFim - m.blFim : null;
      return `<span class="pill ok">Concluído${d > 0 ? ` (+${d} d)` : ""}</span>`; }
    const d = m.fim != null && m.blFim != null ? m.fim - m.blFim : null;
    if (d > 0) return `<span class="pill bad">Atrasado ${d} d</span>`;
    if (m.blFim != null && m.blFim < dd) return `<span class="pill bad">LB vencida</span>`;
    return `<span class="pill todo">No prazo</span>`;
  };
  $("#tMarcos").innerHTML = lista.length ? `<thead><tr><th>Marco</th><th class="num">LB</th><th class="num">Tendência / real</th><th>Situação</th></tr></thead><tbody>`
    + lista.map((m) => `<tr><td class="quebra"><span class="muted">${esc(m.id)}</span> ${esc(m.nome)}${m.critica && m.status !== 2 ? ' <span class="pill run" title="caminho crítico">crítico</span>' : ""}</td>
      <td class="num">${fData(m.blFim)}</td><td class="num">${fData(m.fim)}</td><td>${sit(m)}</td></tr>`).join("") + "</tbody>"
    : `<tbody><tr><td class="muted">Sem marcos neste grupo.</td></tr></tbody>`;
}

function desenharImpacto() {
  const r = ST.retrato;
  const neg = r.impacto.filter((x) => x.desvio < 0).slice(0, 12);
  const max = Math.max(...neg.map((x) => -x.desvio), 1e-9);
  const st = ["não iniciada", "em andamento", "concluída"];
  $("#tImpacto").innerHTML = neg.length ? `<thead><tr><th>Atividade</th><th class="num">Previsto</th><th class="num">Real</th><th class="num">Impacto</th></tr></thead><tbody>`
    + neg.map((x) => `<tr title="${esc(x.grupo)} · ${st[x.status]} · peso ${fP(x.peso, 3)} do contrato · término ${fData(x.fim)} (LB ${fData(x.blFim)})">
      <td class="quebra"><span class="muted">${esc(x.id)}</span> ${esc(x.nome)}<div class="muted peq">${esc(x.grupo)} · ${st[x.status]}</div></td>
      <td class="num">${fP(x.acPrev, 0)}</td><td class="num">${fP(x.acReal, 0)}</td>
      <td class="num"><span class="barrinha" style="--w:${(-x.desvio / max) * 100}%"></span>${fPP(x.desvio, 3)}</td></tr>`).join("") + "</tbody>"
    : `<tbody><tr><td class="muted">Nenhuma atividade atrás do previsto.</td></tr></tbody>`;
}

/* ======================================================================= fechar semana */
const FX = { arquivos: [], cron: null, retrato: null };
const P6 = ["activities", "wbs", "eps", "resources", "baselines", "prev", "real", "tend", "saldo", "quantidades?"];

// SheetJS (a mesma biblioteca do controle de estacas), carregada só quando aparece uma planilha
let xlsxPronto = null;
function carregarXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return (xlsxPronto ??= new Promise((ok, erro) => {
    const s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
    s.onload = () => ok(window.XLSX); s.onerror = () => { xlsxPronto = null; erro(new Error("Não foi possível carregar o leitor de planilhas (sem internet?)")); };
    document.head.append(s);
  }));
}

function montarFechar() {
  const inp = $("#fArqs"), zona = $("#soltar");
  inp.onchange = () => adicionar([...inp.files]);
  zona.addEventListener("dragover", (e) => { e.preventDefault(); zona.classList.add("sobre"); });
  zona.addEventListener("dragleave", () => zona.classList.remove("sobre"));
  zona.addEventListener("drop", (e) => { e.preventDefault(); zona.classList.remove("sobre"); adicionar([...e.dataTransfer.files]); });
  $("#fProcessar").onclick = processar;
  $("#fPublicar").onclick = publicar;
}

async function adicionar(files) {
  $("#fMsg").textContent = "Lendo arquivos…";
  for (const f of files) {
    FX.arquivos = FX.arquivos.filter((a) => a.nome !== f.name);
    if (/\.csv$/i.test(f.name)) {
      const texto = await f.text();
      const a = { nome: f.name, tam: f.size, texto, tipo: identificar(f.name, texto), data: f.lastModified };
      try { const h = lerHistograma(texto, f.name); if (h) { a.tipo = "histograma"; a.doc = h; a.texto = null; a.fixo = true; } }
      catch (e) { a.fixo = true; a.tipo = null; a.erro = e.message; }
      FX.arquivos.push(a);
    } else if (/\.xls[xm]?$/i.test(f.name)) {
      const a = { nome: f.name, tam: f.size, tipo: null, data: f.lastModified, fixo: true };
      try {
        $("#fMsg").textContent = `Abrindo ${f.name}…`;
        const XLSX = await carregarXLSX(), buf = await f.arrayBuffer();
        const nomes = XLSX.read(buf, { type: "array", bookSheets: true }).SheetNames;
        if (ehMedicao(nomes)) {
          a.doc = lerMedicao(XLSX.read(buf, { type: "array", cellDates: true, sheets: ABAS_MEDICAO }), XLSX, f.name); a.tipo = "medicao";
        } else if (ehApropriacao(nomes)) {
          a.doc = lerApropriacao(XLSX.read(buf, { type: "array", cellDates: true }), XLSX, f.name); a.tipo = a.doc ? "apropriacao" : null;
        } else {
          a.prog = lerProgramacao(XLSX.read(buf, { type: "array", cellDates: true }), XLSX, f.name);
          if (a.prog) a.tipo = "programacao";
        }
        if (!a.tipo) a.erro = "planilha não reconhecida (ainda não há leitor para ela)";
      } catch (e) { console.error(e); a.erro = e.message || String(e); }
      FX.arquivos.push(a);
    }
  }
  $("#fMsg").textContent = "";
  FX.cron = FX.retrato = null; $("#fPrevia").hidden = true;
  listarArquivos();
}

function listarArquivos() {
  const OBRIG = ["activities", "wbs", "real", "tend"];
  const tipos = Object.keys(NOMES_TIPO).filter((k) => k !== "quantidades?");
  const rotDoc = (a) => a.tipo === "programacao" ? `<b>Programação semanal</b> <span class="muted">${a.prog.numero ? "S" + a.prog.numero + " · " : ""}${fBR(a.prog.inicio)} a ${fBR(a.prog.fim)}</span>`
    : a.tipo === "medicao" ? `<b>Boletim de medição</b> <span class="muted">BM ${a.doc.numero} · competência ${fMesC(a.doc.competencia)}</span>`
    : a.tipo === "apropriacao" ? `<b>Apropriação diária</b> <span class="muted">${a.doc.nDias} dias · até ${fBR(a.doc.ultimoDia)}</span>`
    : a.tipo === "histograma" ? `<b>Histograma previsto</b> <span class="muted">${a.doc.funcoes.length} funções · ${esc(a.doc.fonte)}</span>`
    : `<span class="erro">${esc(a.erro || "não reconhecido")}</span>`;
  const reconhecido = (a, i) => a.fixo ? rotDoc(a)
    : `<select data-i="${i}"><option value="">(ignorar)</option>${tipos.map((t) => `<option value="${t}"${a.tipo === t ? " selected" : ""}>${esc(NOMES_TIPO[t])}</option>`).join("")}</select>`;
  const usados = new Map();
  for (const a of FX.arquivos) if (a.tipo && !usados.has(a.tipo)) usados.set(a.tipo, a);
  $("#fLista").innerHTML = FX.arquivos.length ? `<thead><tr><th>Arquivo</th><th class="num">Tamanho</th><th>Modificado</th><th>Reconhecido como</th><th></th></tr></thead><tbody>`
    + FX.arquivos.map((a, i) => `<tr><td>${esc(a.nome)}</td><td class="num">${nf(1).format(a.tam / 1048576)} MB</td><td>${new Date(a.data).toLocaleString("pt-BR")}</td>
      <td>${reconhecido(a, i)}
      ${a.tipo && P6.includes(a.tipo) && usados.get(a.tipo) !== a ? '<span class="pill bad">repetido: vale o primeiro</span>' : ""}</td>
      <td><button class="btn sec sm" data-x="${i}">×</button></td></tr>`).join("") + "</tbody>" : "";
  $("#fLista").querySelectorAll("select").forEach((s) => s.onchange = () => { FX.arquivos[+s.dataset.i].tipo = s.value || null; FX.cron = null; $("#fPrevia").hidden = true; listarArquivos(); });
  $("#fLista").querySelectorAll("[data-x]").forEach((b) => b.onclick = () => { FX.arquivos.splice(+b.dataset.x, 1); FX.cron = null; $("#fPrevia").hidden = true; listarArquivos(); });
  const temP6 = FX.arquivos.some((a) => P6.includes(a.tipo)), progs = FX.arquivos.filter((a) => a.prog || a.doc);
  const falta = temP6 ? OBRIG.filter((t) => !usados.has(t)) : [];
  const avisos = [];
  if (falta.length) avisos.push("Faltam: " + falta.map((t) => NOMES_TIPO[t]).join(", "));
  if (temP6 && !usados.has("prev")) avisos.push("Sem Previsto: será usado o da última publicação");
  if (temP6 && !usados.has("eps")) avisos.push("Sem Project_EPS: a data de corte sai do nome do projeto");
  if (!temP6 && progs.length) avisos.push("Sem os CSV do P6: o cronograma e o retrato da semana não mudam");
  $("#fMsg").textContent = FX.arquivos.length ? avisos.join(" · ") : "";
  $("#fProcessar").disabled = falta.length > 0 || (!temP6 && !progs.length);
}

async function processar() {
  const b = $("#fProcessar"); b.disabled = true; $("#fMsg").textContent = "Processando…";
  await new Promise((ok) => setTimeout(ok, 30));
  try {
    const arqs = {};
    for (const a of FX.arquivos) if (a.tipo && a.texto != null && !arqs[a.tipo]) arqs[a.tipo] = a.texto;
    FX.cron = FX.retrato = null;
    FX.progs = FX.arquivos.filter((a) => a.prog);
    FX.docs = FX.arquivos.filter((a) => a.doc);
    if (!Object.keys(arqs).length) { $("#fMsg").textContent = ""; mostrarPrevia(); return; }
    let prevAnterior = null;
    if (!arqs.prev) {
      $("#fMsg").textContent = "Buscando o previsto da última publicação…";
      prevAnterior = await ST.G.lerCronograma();
      if (!prevAnterior) throw new Error("Não há publicação anterior: inclua o fQuantidades Previsto.");
    }
    const t0 = performance.now();
    FX.cron = montarCronograma(arqs, { prevAnterior });
    FX.retrato = calcularRetrato(FX.cron);
    $("#fMsg").textContent = `Processado em ${nf(1).format((performance.now() - t0) / 1000)} s.`;
    mostrarPrevia();
  } catch (e) {
    console.error(e); $("#fMsg").innerHTML = `<span class="erro">${esc(e.message || e)}</span>`;
  } finally { b.disabled = false; }
}

function mostrarPrevia() {
  const c = FX.cron, r = FX.retrato;
  const tam = (x) => nf(0).format(JSON.stringify(x).length / 1024) + " KB";
  $("#fResumo").innerHTML = (r ? previaP6(c, r, tam) : "") + previaProgs(tam) + previaDocs(tam);
  $("#fPrevia").hidden = false;
  $("#fProg").textContent = "";
  $("#fPublicar").disabled = false;
}

function previaProgs(tam) {
  if (!FX.progs?.length) return "";
  // atividades do cronograma, para conferir os IDs P6 da programação
  const ids = FX.retrato ? new Set(FX.retrato.janela.ativ.map((a) => a[0])) : null;
  return FX.progs.map(({ prog: p }) => {
    const todos = [...(p.semana?.itens || []), ...(p.lookahead?.itens || [])];
    const semId = todos.filter((x) => !x.idP6).length, foraJanela = ids ? todos.filter((x) => x.idP6 && !ids.has(x.idP6)).length : null;
    const ja = ST.indice?.programacoes?.[p.inicio];
    const avisos = [];
    if (ja) avisos.push(`Já existe programação publicada para ${fBR(p.inicio)}: ela será substituída${ja.ppc != null && p.ppc?.ppc == null ? " (a publicada tem PPC apurado e esta não!)" : ""}.`);
    if (FX.retrato && p.inicio !== FX.retrato.corte && p.fim < FX.retrato.corte) avisos.push("Esta programação é de uma semana já encerrada: entra no histórico do PPC.");
    if (semId) avisos.push(`${semId} linha(s) sem ID P6.`);
    if (foraJanela) avisos.push(`${foraJanela} linha(s) com ID P6 fora da janela de 4 meses do cronograma (conferir o ID).`);
    const pp = p.ppc;
    return `<h3 class="sub-graf">Programação semanal${p.numero ? " S" + p.numero : ""} <span class="muted">${esc(p.arquivo)}</span></h3>
    <div class="grid kpis">
      <div class="card kpi"><span class="l">Semana (W0)</span><span class="v">${fBR(p.inicio)}</span><span class="l">a ${fBR(p.fim)} · emitida em ${fBR(p.emissao)}</span></div>
      <div class="card kpi"><span class="l">Atividades programadas</span><span class="v">${pp?.programadas ?? 0}</span><span class="l">${p.lookahead ? p.lookahead.itens.length + " nas duas semanas seguintes" : "sem aba W1-W2"}</span></div>
      <div class="card kpi"><span class="l">PPC</span><span class="v">${pp?.ppc == null ? "não apurado" : fP(pp.ppc, 0)}</span><span class="l">${pp ? `${pp.concluidas} S · ${pp.nao} N · ${pp.pendentes} sem resposta` : ""}</span></div>
      <div class="card kpi"><span class="l">Espaço no banco</span><span class="v peq">${tam(p)}</span><span class="l">uma por semana, fica no histórico</span></div>
    </div>${avisos.length ? `<div class="info aviso">${avisos.map(esc).join("<br>")}</div>` : ""}`;
  }).join("");
}

function previaDocs(tam) {
  const kpi = (l, v, sub) => `<div class="card kpi"><span class="l">${l}</span><span class="v">${v}</span><span class="l">${sub}</span></div>`;
  const mi = (v) => (v == null ? "—" : "R$ " + nf(2).format(v / 1e6) + " mi");
  return (FX.docs || []).map(({ tipo, doc: d }) => {
    if (tipo === "medicao") {
      const r = resumoMedicao(d), ja = ST.indice?.medicoes?.[d.competencia];
      return `<h3 class="sub-graf">Boletim de medição <span class="muted">${esc(d.arquivo)}</span></h3><div class="grid kpis">
        ${kpi("BM / competência", `BM ${d.numero}`, `${fMesC(d.competencia)} · ${esc(d.periodo)}`)}
        ${kpi("Medido no mês", mi(r.servicos), `líquido ${mi(r.liquido)}`)}
        ${kpi("Medido acumulado", mi(r.acum), `${fP(r.pct)} do contrato (${mi(d.contrato)})`)}
        ${kpi("CAPEX", `${d.capex.pacotes.length} linhas`, `${d.capex.meses.length} meses · ${fMesC(d.capex.meses[0])} a ${fMesC(d.capex.meses.at(-1))}`)}
        ${kpi("Espaço no banco", tam(d), "uma por competência")}</div>
        ${ja ? `<div class="info aviso">Já existe o BM da competência ${fMesC(d.competencia)}: ele será substituído.</div>` : ""}`;
    }
    if (tipo === "apropriacao") {
      const u = d.ultimo, nf0 = (v) => nf(0).format(v ?? 0);
      return `<h3 class="sub-graf">Apropriação diária <span class="muted">${esc(d.arquivo)} · só contagens, sem nomes</span></h3><div class="grid kpis">
        ${kpi("Período", `${d.nDias} dias`, `${fBR(d.primeiroDia)} a ${fBR(u[0])}`)}
        ${kpi(`Último dia (${fBR(u[0])})`, nf0(u[1] + u[2] + u[3]), `presentes: ${nf0(u[1])} MOI · ${nf0(u[2])} MOD · ${nf0(u[3])} terceirizados · ${nf0(u[4])} afastados`)}
        ${kpi("Funções", nf0(Object.keys(d.nomesFuncao).length), `${Object.keys(d.meses).length} meses`)}
        ${kpi("Espaço no banco", tam(d), "substitui a anterior (o arquivo já é acumulado)")}</div>`;
    }
    if (tipo === "histograma") {
      const tot = d.meses.map((_, i) => d.funcoes.reduce((s, f) => s + f.v[i], 0)), pico = Math.max(...tot);
      return `<h3 class="sub-graf">Histograma previsto <span class="muted">${esc(d.arquivo)}</span></h3><div class="grid kpis">
        ${kpi("Fonte", `${d.funcoes.length} funções`, esc(d.fonte))}
        ${kpi("Meses", `${d.meses.length}`, `${fMesC(d.meses[0])} a ${fMesC(d.meses.at(-1))}`)}
        ${kpi("Pico", nf(0).format(pico), `em ${fMesC(d.meses[tot.indexOf(pico)])} · ${d.funcoes.filter((f) => f.tipo === "MOI").length} funções MOI`)}</div>`;
    }
    return "";
  }).join("");
}

function previaP6(c, r, tam) {
  const k = r.kpis;
  const ja = ST.indice?.semanas?.[r.corte], ult = ST.indice?.ultimo;
  const avisos = [...c.avisos];
  if (ja) avisos.push(`Já existe a semana com corte em ${fBR(r.corte)}: ela será substituída.`);
  if (ult && r.corte < ult) avisos.push(`O corte (${fBR(r.corte)}) é anterior à última publicação (${fBR(ult)}): o cronograma vigente passará a ser este, mais antigo.`);
  return `<h3 class="sub-graf">Cronograma (P6)</h3>
    <div class="grid kpis">
      <div class="card kpi"><span class="l">Projeto</span><span class="v peq">${esc(c.projeto.nome)}</span><span class="l">${esc(c.projeto.id)}</span></div>
      <div class="card kpi"><span class="l">Data de corte</span><span class="v">${fBR(r.corte)}</span><span class="l">semana de referência S${r.semana} · fonte: ${esc(c.projeto.origemCorte)}</span></div>
      <div class="card kpi"><span class="l">LB acumulada</span><span class="v">${fP(k.lbAcum)}</span><span class="l">${esc(c.projeto.baseline || "")}</span></div>
      <div class="card kpi"><span class="l">Realizado acumulado</span><span class="v">${fP(k.realAcum)}</span><span class="l">desvio ${fPP(k.desvAcum)} · SPI ${nf(2).format(k.spi)}</span></div>
      <div class="card kpi"><span class="l">Conteúdo</span><span class="v peq">${nf(0).format(c.ativ.length)} atividades</span><span class="l">${c.recursos.length} recursos · previsto do ${esc(c.prevDe)}</span></div>
      <div class="card kpi"><span class="l">Espaço no banco</span><span class="v peq">${tam({ a: c.ativ, q: c.q, e: c.eap })}</span><span class="l">cronograma (substitui o anterior) + retrato ${tam(r)}</span></div>
    </div>
    ${avisos.length ? `<div class="info aviso">${avisos.map(esc).join("<br>")}</div>` : ""}`;
}

async function publicar() {
  const b = $("#fPublicar"); b.disabled = true;
  try {
    const info = (a) => ({ nome: a.nome, tipo: a.tipo, tam: a.tam, modificado: new Date(a.data).toISOString() });
    const feito = [];
    if (FX.cron) {
      const arquivos = FX.arquivos.filter((a) => a.tipo && P6.includes(a.tipo)).map(info);
      await ST.G.publicarSemana({ cron: FX.cron, retrato: FX.retrato, arquivos }, (m) => ($("#fProg").textContent = m));
      ST.cache.set(FX.retrato.corte, FX.retrato);
      feito.push(`semana S${FX.retrato.semana}`);
    }
    for (const a of FX.progs || []) {
      $("#fProg").textContent = `Gravando a programação de ${fBR(a.prog.inicio)}…`;
      await ST.G.publicarProgramacao(a.prog, info(a));
      ST.progs.set(a.prog.inicio, a.prog);
      feito.push(`programação${a.prog.numero ? " S" + a.prog.numero : ""}`);
    }
    for (const a of FX.docs || []) {
      const d = a.doc;
      $("#fProg").textContent = `Gravando ${a.nome}…`;
      if (a.tipo === "medicao") { await ST.G.publicarDocumento("medicoes", d.competencia, d, { chave: "medicoes", sub: d.competencia, resumo: resumoMedicao(d) }, info(a)); feito.push(`BM ${d.numero}`); }
      if (a.tipo === "apropriacao") { await ST.G.publicarDocumento("efetivo", "apropriacao", d, { chave: "efetivo", sub: "apropriacao", resumo: { arquivo: d.arquivo, ultimoDia: d.ultimoDia, dias: d.nDias } }, info(a)); feito.push("apropriação"); }
      if (a.tipo === "histograma") { await ST.G.publicarDocumento("efetivo", "histograma", d, { chave: "efetivo", sub: "histograma", resumo: { arquivo: d.arquivo, fonte: d.fonte } }, info(a)); feito.push("histograma previsto"); }
      ST.docs.set(a.tipo === "medicao" ? "medicoes/" + d.competencia : "efetivo/" + a.tipo, d);
    }
    ST.indice = await ST.G.lerIndice();
    preencherSemanas();
    if (FX.retrato) await carregarSemana(FX.retrato.corte);
    $("#fProg").innerHTML = `<span class="ok">Publicado: ${esc(feito.join(" e "))}.</span> <a href="#" id="verPainel">Ver no painel</a>`;
    const destino = FX.cron ? "painel" : FX.progs?.length ? "prog" : FX.docs?.some((a) => a.tipo === "medicao") ? "fin" : "efetivo";
    $("#verPainel").onclick = (e) => { e.preventDefault(); abrirAba(destino); };
  } catch (e) {
    console.error(e); $("#fProg").innerHTML = `<span class="erro">Falhou: ${esc(e.code === "permission-denied" ? "sem permissão (as regras do Firestore com a coleção gerencial já foram publicadas?)" : e.message || e)}</span>`;
    b.disabled = false;
  }
}
