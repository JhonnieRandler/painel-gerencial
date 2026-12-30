/* Painel Gerencial — telas.
   Painel: KPIs da semana, curva S (previsto x realizado x tendência), avanço semanal, avanço por EAP
   (no formato do relatório OPR: peso, mês anterior, semana, acumulado, peso x desvio), marcos e as
   atividades que mais pesam no desvio. Tudo sai do RETRATO da semana escolhida (firebase/gerencial.js).
   Programação e 4 meses: js/visoes.js.
   Fechar semana: lê os CSV do P6 e a planilha da programação semanal no navegador (js/p6.js,
   js/programacao.js), calcula o retrato (js/calculos.js), mostra para conferir e publica. */
import { carregarXLSX } from "../../controles/js/sessao.js";
import { imprimirTela } from "../../controles/js/imprimir.js";
import { identificar, montarCronograma, NOMES_TIPO, isoParaDia, limitesSemana } from "./p6.js";
import { calcularRetrato, conferirSemana, acumAte, impactos, mapaEap } from "./calculos.js";
import { linhas, colunas, legenda } from "./graficos.js";
import { copiarGrupos, lerProgramacao, progDoCorte, progEncerrada } from "./programacao.js";
import { ehMedicao, ABAS_MEDICAO, lerMedicao, resumoMedicao } from "./medicao.js";
import { ligarFotos } from "./fotos.js";
import { abaSuprimentos, lerSuprimentos, resumoSuprimentos, situacaoSuprimentos, ETAPAS } from "./suprimentos.js";
import { ehApropriacao, juntarMeses, lerApropriacao, lerHistograma } from "./efetivo.js";
import { abasLookahead, lerLookahead, resumoLookahead, desenharLookahead } from "./lookahead.js";
import { abaProjetos, avisosRevisao, contar, coresDosControles, desenharProjetos, lerProjetos, resumoProjetos, revisoes } from "./projetos.js";
import { desenharProgramacao, desenharJanela, ligarJanela } from "./visoes.js";
import { desenharFinanceiro, desenharEfetivo, desenharConfigEfetivo, configPendente } from "./visoes2.js";
import { somar, serieMensal, semanasHtml, desenharMensal, posCorte } from "./curvas.js";
import { montarRelatorio, ajustarEscala, baixarA3 } from "./relatorio.js";
import { montarResumo, noCelular } from "./resumoCelular.js";
import { modeloEfetivo } from "./efetivo.js";
import { mesesEfetivo } from "./visoes2.js";
import { iniciarRecorte, aoMudar, fonteAtual, garantirFonte, esquecerFonte, efetivos, dentro, nomeRecorte, ativo as recorteAtivo } from "./recorte.js";

import { abrirAnalise } from "./visaoAnalise.js";
import { abrirApresentacao } from "./visaoApresentacao.js";
import { $, DIA, esc, nf, fP, fPP, fRel, fData, fDataC, fMes, fBR, fMesC, fMi, COR, cardDuplo, aparar } from "./util.js";

const ST = { G: null, indice: null, retrato: null, cache: new Map(), grupo: "", abertos: new Set(), grupoMarcos: null,
  progs: new Map(), prog: null, ppcPend: new Set(),   // ppcPend: programações com marcação S/N ainda não gravada
  aba: "relatorio", docs: new Map(), modoCurva: "mes" };
// o relatório A3 é a primeira tela; "painel" = aba Curvas (curvas, quadros e EAP, com o recorte da EAP)
const ABAS = ["relatorio", "painel", "prog", "wla", "meses", "fin", "efetivo", "proj", "analise", "ppt", "fechar"];

/* ======================================================================= início */
export async function iniciar({ G, indice }) {
  ST.G = G; ST.indice = indice;
  // abas
  document.querySelectorAll("#nav button").forEach((b) => b.onclick = () => abrirAba(b.dataset.tab));
  $("#rlPdf").onclick = () => (ST.aba !== "relatorio" ? pdfDaAba() : baixarA3(ST.retrato?.semana));
  $("#selSemana").onchange = (e) => carregarSemana(e.target.value);
  $("#selProg").onchange = (e) => carregarProgramacao(e.target.value);
  $("#pSalvarPpc").onclick = salvarPpc;
  ligarJanela(() => ST.retrato && desenharJanela({ retrato: ST.retrato }));
  document.querySelectorAll("#cvModo button").forEach((b) => (b.onclick = () => { ST.modoCurva = b.dataset.m; desenharCurvas(); }));
  $("#selBm").onchange = (e) => abrirFinanceiro(e.target.value);
  $("#selEfMes").onchange = (e) => abrirEfetivo(e.target.value);
  const redesenhar = () => { if (ST.aba === "fin") abrirFinanceiro(); if (ST.aba === "efetivo") abrirEfetivo(); };
  let t3; new ResizeObserver(() => { clearTimeout(t3); t3 = setTimeout(redesenhar, 150); }).observe($("#main"));
  addEventListener("tema", redesenhar);
  $("#selMarcos").onchange = (e) => { ST.grupoMarcos = e.target.value; desenharMarcos(); };
  let t; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(desenharCurvas, 120); }).observe($("#gCurva"));
  let t2; new ResizeObserver(() => { clearTimeout(t2); t2 = setTimeout(() => ST.aba === "prog" && ST.prog && desenharProg(), 120); }).observe($("#gPpc"));
  addEventListener("tema", () => desenharCurvas());
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => desenharCurvas());
  addEventListener("beforeunload", (e) => { if (ST.ppcPend.size || configPendente()) { e.preventDefault(); e.returnValue = ""; } });
  montarFechar();
  await iniciarRecorte(() => ST.G.lerCronograma());
  aoMudar(redesenharRecorte);
  preencherSemanas();
  if (indice?.ultimo) await carregarSemana(indice.ultimo);
  else { $("#vazio").hidden = false; $("#painel").hidden = true; $("#fonte").textContent = "Nenhuma semana publicada"; }
  const aba = location.hash.slice(1);
  abrirAba(ABAS.includes(aba) && (aba !== "fechar" || document.body.dataset.edita) ? aba : "relatorio");
}

/** O recorte (só da aba Curvas) mudou. */
function redesenharRecorte() {
  if (!ST.retrato) return;
  ST.abertos.clear();
  desenharPainel();
}

/** PDF da aba aberta (controles/js/imprimir.js). O Relatório A3 e a análise têm folhas próprias. */
function pdfDaAba() {
  if (ST.aba === "analise" && !$("#anRelBtn").hidden) return $("#anRelBtn").click();
  const aba = $(`#nav button[data-tab="${ST.aba}"]`)?.textContent.trim() || "";
  return imprimirTela({ titulo: `Painel Gerencial · ${aba}`, info: ST.retrato ? `até ${fBR(ST.retrato.corte)}` : "" });
}

/** A apresentação é da semana escolhida no topo. */
const abrirPpt = () => { const r = ST.retrato; return abrirApresentacao({ G: ST.G, indice: ST.indice, corte: r?.corte, dados: () => reunirA3(r) }); };

function abrirAba(id) {
  document.querySelectorAll("#nav button").forEach((b) => b.setAttribute("aria-current", b.classList.toggle("on", b.dataset.tab === id) ? "page" : "false"));
  document.querySelectorAll(".tab").forEach((s) => s.classList.toggle("on", s.id === "tab-" + id));
  history.replaceState(null, "", location.pathname + location.search + (id === "relatorio" ? "" : "#" + id));
  ST.aba = id;
  $("#rlPdf").hidden = id === "fechar" || id === "ppt";
  if (id === "painel") desenharCurvas();
  if (id === "prog") abrirProgramacao();
  if (id === "meses") ST.retrato ? desenharJanela({ retrato: ST.retrato }) : ($("#jAviso").hidden = false);
  if (id === "relatorio") abrirRelatorio();
  if (id === "fin") abrirFinanceiro();
  if (id === "efetivo") abrirEfetivo();
  if (id === "wla") abrirLookahead();
  if (id === "proj") abrirProjetos();
  if (id === "ppt") abrirPpt();
  if (id === "analise") abrirAnalise({ G: ST.G, indice: () => ST.indice, lerDoc, recarregar: async () => { ST.indice = await ST.G.lerIndice(); } });
}

/* ======================================================================= relatório A3 */
let rlLigado = false;
const abrirRelatorio = () => montarA3().catch((e) => {      // rede caiu no meio: avisa e deixa tentar de novo
  console.error(e);
  $("#rlFolhas").innerHTML = `<div class="info aviso">Não foi possível montar o relatório: ${esc(e.message || e)}. <button class="btn sec sm">Tentar de novo</button></div>`;
  $("#rlCel").innerHTML = $("#rlFolhas").innerHTML;            // no celular as folhas ficam escondidas
  document.querySelectorAll("#rlFolhas button,#rlCel button").forEach((b) => (b.onclick = abrirRelatorio));
});
async function montarA3() {
  const r = ST.retrato; if (!r) { $("#rlFolhas").innerHTML = $("#rlCel").innerHTML = `<div class="info">Nenhuma semana publicada.</div>`; return; }
  if (!rlLigado) {
    rlLigado = true;
    let t; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(ajustarEscala, 100); }).observe($("#rlVista"));
  }
  // esqueleto da folha enquanto o relatório é montado
  $("#rlFolhas").style.transform = "none";
  $("#rlFolhas").innerHTML = `<span class="sk" style="width:${$("#rlVista").clientWidth - 2}px;aspect-ratio:420/297;border-radius:4px"></span>`;
  $("#rlVista").style.height = "auto";
  $("#rlCel").innerHTML = `<span class="sk" style="height:120px"></span><span class="sk" style="height:200px"></span><span class="sk" style="height:260px"></span>`;
  const c = await reunirA3(r);
  if (ST.retrato !== r) return;            // trocaram de semana enquanto os dados chegavam: a outra montagem desenha
  montarRelatorio(c); montarResumo(c);
  ligarFotos(c.fotos, async (F) => {
    const doc = { fotos: F }, n = F.filter((f) => f.img).length;
    await ST.G.publicarDocumento("fotos", r.corte, doc, { chave: "fotos", sub: r.corte, resumo: { n } });
    ST.docs.set("fotos/" + r.corte, doc);
    ST.indice = { ...ST.indice, fotos: { ...(ST.indice?.fotos || {}), [r.corte]: { n } } };
  });
}

/** Dados do relatório de uma semana (retrato r), usados no A3, no resumo do celular e nos slides extras da apresentação. */
async function reunirA3(r) {
  // o relatório é sempre do contrato inteiro (o recorte da EAP é só da aba Curvas)
  const ref = r.semana - 1, F = await garantirFonte(), G = r.grupos[0], m = metricas(r, G);
  const vigente = F && isoParaDia(r.corte) === F.corte;
  // EAP: total e o nível 1
  const eap = [{ nome: "Total do contrato", nivel: 0, m }];
  for (const f of filhosEap(r, "")) { const g = f.prev ? f : grupoDe(r, [f.path], f.nome), mf = g && metricas(r, g); if (mf) eap.push({ nome: f.nome, nivel: 1, m: mf }); }
  const total = centesimos(m), imps = impactos(total, eap.slice(1).map((e) => e.m)); eap.forEach((e, i) => (e.imp = i ? imps[i - 1] : total));
  // marcos: os "Principais Marcos de Contrato" (grupo da EAP de marcos); sem ele, todos
  const principais = r.marcos.filter((x) => /principa/i.test(x.grupo));
  const marcos = (principais.length ? principais : r.marcos).slice(0, 12);
  // 4 meses (Gantt): as abertas mais importantes (críticas e mais atrasadas), na ordem de início, e os marcos do período
  const jr = r.janela, JC = jr ? Object.fromEntries(jr.campos.map((c, i) => [c, i])) : {};
  const idsMarco = new Set(r.marcos.map((x) => x.id));
  const janela = jr && { ini: isoParaDia(jr.ini), fim: isoParaDia(jr.fim), corte: isoParaDia(r.corte),
    ativ: jr.ativ.filter((a) => a[JC.status] !== 2 && a[JC.ini] != null && a[JC.fim] > a[JC.ini] && !idsMarco.has(a[JC.id]))
      .map((a) => ({ nome: a[JC.nome], ini: a[JC.ini], fim: a[JC.fim], status: a[JC.status], critica: a[JC.critica], delta: a[JC.fim] != null && a[JC.blFim] != null ? a[JC.fim] - a[JC.blFim] : null }))
      .sort((x, y) => (y.critica - x.critica) || ((y.delta ?? -1e9) - (x.delta ?? -1e9))).slice(0, 14).sort((x, y) => x.ini - y.ini),
    marcos: r.marcos.filter((x) => x.status !== 2 && x.fim >= isoParaDia(jr.ini) && x.fim <= isoParaDia(jr.fim)).slice(0, 8) };
  // financeiro e efetivo (contrato inteiro)
  const ultComp = Object.keys(ST.indice?.medicoes || {}).sort().at(-1), bm = ultComp ? await lerDoc("medicoes", ultComp) : null;
  let fin = null;
  if (bm) { const I = Object.fromEntries(bm.campos.map((c, i) => [c, i])); const bms = bm.quadro.filter((l) => l[I.n] > 0).map((l) => l[I.comp]);
    fin = { bm, comp: [...bms].reverse().find((c) => c <= r.corte.slice(0, 7)) ?? bms.at(-1) }; }
  const { ap, hist, cfg } = await dadosEfetivo();
  let efx = null;
  if (ap) { const ms = mesesEfetivo(ap, hist), mes = Object.keys(ap.meses).sort().reverse().find((x) => x <= r.corte.slice(0, 7)) ?? Object.keys(ap.meses).sort().at(-1);
    efx = { M: modeloEfetivo(ap, hist, cfg), ap, hist, ms, mes }; }
  // programação da semana que se abre no corte (como na aba)
  const pi = progDoCorte(Object.keys(ST.indice?.programacoes || {}), r.corte);
  let prog = null;
  if (pi) { prog = ST.progs.get(pi) ?? await ST.G.lerProgramacao(pi); if (prog) ST.progs.set(pi, prog); }
  const enc = progEncerrada(Object.keys(ST.indice?.programacoes || {}), r.corte), ppcAnt = enc ? { inicio: enc, ...ST.indice.programacoes[enc] } : null;
  // fornecimentos: o que precisa chegar nos próximos 30 dias e ainda não está contratado
  const supDoc = ST.indice?.suprimentos ? await lerDoc("suprimentos", "plano") : null;
  const ate60 = new Date(Date.parse(r.corte) + 60 * 864e5).toISOString().slice(0, 10);
  const sup = supDoc && { ...situacaoSuprimentos(supDoc, r.corte, ate60), atualizado: supDoc.atualizado, ate: ate60, corte: r.corte, etapas: ETAPAS };
  // registro fotográfico: 3 fotos por data de corte (js/fotos.js)
  const fotos = ST.indice?.fotos?.[r.corte] ? (await lerDoc("fotos", r.corte))?.fotos || [] : [];
  return {
    r, periodo: `${fDataC(semIni(r, ref))} a ${fData(semFim(r, ref))}`,
    kpis: { semPrev: m.semPrev, semReal: m.semReal, acPrev: m.acPrev, acReal: m.acReal, spi: m.acPrev ? m.acReal / m.acPrev : null, fimSem: semFim(r, ref) },
    mensal: vigente ? serieMensal(F, somar(F, [])) : mensalDoRetrato(r), semanas: semanasDe(r, G),
    eap, marcos, janela, fin, ef: efx, prog, ppcAnt, sup, fotos, impacto: r.impacto.filter((x) => x.desvio < 0).slice(0, 12),
  };
}

/** Curva mensal do contrato pelos valores mensais guardados no retrato (semanas antigas). */
function mensalDoRetrato(r) {
  const M = r.mensal; if (!M?.meses?.length) return null;
  const T = M.prev.reduce((a, b) => a + b, 0) || 1, mc = r.corte.slice(0, 7);
  const fimMes = new Date(Date.UTC(+mc.slice(0, 4), +mc.slice(5, 7), 0)).toISOString().slice(0, 10);
  const ultF = M.meses.findLastIndex((m) => (r.corte >= fimMes ? m <= mc : m < mc));
  let ap = 0, ar = 0, at = 0; const lb = [], real = [], tend = [];
  M.meses.forEach((m, i) => { ap += M.prev[i]; ar += M.real[i]; at += M.tend[i];
    lb.push(ap / T); real.push(i <= ultF ? ar / T : null); tend.push(i >= ultF ? at / T : null); });
  return { n: M.meses.length, rot: M.meses.map(fMesC), lb, real, tend, ultF, ...posCorte(isoParaDia(r.corte), M.meses.indexOf(mc)) };
}

/* ======================================================================= financeiro e efetivo */
async function lerDoc(col, id) {
  const k = col + "/" + id;
  if (!ST.docs.has(k)) ST.docs.set(k, await ST.G.lerDocumento(col, id));
  return ST.docs.get(k);
}
// 6WLA: a da reunião mais recente
async function abrirLookahead(semana = "todas") {
  const ult = Object.keys(ST.indice?.lookahead || {}).sort().at(-1), d = ult ? await lerDoc("lookahead", ult) : null;
  $("#wVazio").hidden = !!d; $("#wConteudo").hidden = !d;
  if (d) desenharLookahead({ doc: d, cron: await garantirFonte(), semana, aoFiltrar: abrirLookahead });
}
// controle de projetos da Engenharia: sempre a revisão mais nova (não segue a semana), comparada com a anterior ou com a escolhida
async function abrirProjetos(comparar) {
  const R = revisoes(ST.indice), ler = (r) => (r ? lerDoc("projetos", "rev" + r.num) : null);
  const [d, antes] = await Promise.all([ler(R[0]), ler(R.slice(1).find((r) => r.num === comparar) || R[1])]);
  $("#pjVazio").hidden = !!d; $("#pjConteudo").hidden = !d;
  if (d) desenharProjetos(d, { publicadas: R, antes, aoComparar: abrirProjetos });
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
/** Apropriação, histograma previsto e a configuração de funções (grupos e MOI/MOD). */
async function dadosEfetivo() {
  const e = ST.indice?.efetivo || {};
  const [ap, hist, cfg] = await Promise.all([e.apropriacao ? lerDoc("efetivo", "apropriacao") : null, e.histograma ? lerDoc("efetivo", "histograma") : null,
    e.config ? lerDoc("efetivo", "config") : null]);
  return { ap, hist, cfg: cfg || {} };
}
async function salvarConfigEfetivo(cfg) {
  await ST.G.publicarDocumento("efetivo", "config", cfg, { chave: "efetivo", sub: "config",
    resumo: { grupos: new Set(Object.values(cfg.grupos)).size, funcoesAgrupadas: Object.keys(cfg.grupos).length, classes: Object.keys(cfg.classe).length } });
  ST.docs.set("efetivo/config", cfg);
  ST.indice = await ST.G.lerIndice();
  abrirEfetivo(ST.mesEf);
}
async function abrirEfetivo(mes) {
  const { ap, hist, cfg } = await dadosEfetivo();
  const ms = ap ? Object.keys(ap.meses).sort().reverse() : [];
  $("#selEfMes").innerHTML = ms.map((m) => `<option value="${m}">${fMesC(m)}</option>`).join("");
  $("#selEfRot").hidden = !ms.length;
  const alvo = mes ?? (ms.includes(ST.mesEf) ? ST.mesEf : ms.find((m) => !ST.retrato || m <= ST.retrato.corte.slice(0, 7)) ?? ms[0]);
  ST.mesEf = alvo; if (alvo) $("#selEfMes").value = alvo;
  desenharEfetivo({ ap, hist, mes: alvo, cfg });
  if (ap || hist) desenharConfigEfetivo({ ap, hist, cfg, salvar: salvarConfigEfetivo });
}

function preencherSemanas() {
  const sem = Object.entries(ST.indice?.semanas || {}).sort((a, b) => b[0].localeCompare(a[0]));
  $("#selSemana").innerHTML = sem.map(([c, s]) => `<option value="${c}">${noCelular() ? fBR(c).replace(/20(\d\d)$/, "$1") : `até ${fBR(c)}`}</option>`).join("");
  if (ST.retrato) $("#selSemana").value = ST.retrato.corte;
  $("#selSemanaRot").hidden = !sem.length;
  // tabela da aba Fechar semana
  $("#fSemanas").innerHTML = sem.length ? `<thead><tr><th>Semana até</th><th class="num">LB acum.</th><th class="num">Real acum.</th><th class="num">Desvio</th><th class="num">SPI</th><th>Projeto P6</th><th>Publicado por</th><th></th></tr></thead><tbody>`
    + sem.map(([c, s]) => `<tr><td>${fBR(c)}</td><td class="num">${fP(s.lbAcum)}</td><td class="num">${fP(s.realAcum)}</td><td class="num">${fPP(s.desvAcum)}</td><td class="num">${s.spi == null ? "—" : nf(2).format(s.spi)}</td><td class="muted">${esc(s.projeto)}</td><td class="muted">${esc(s.por || "")}</td><td><button class="btn sec sm" data-rem="${c}">Remover</button></td></tr>`).join("") + "</tbody>"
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

let semPedida = null;            // rede lenta: só vale a última semana escolhida
async function carregarSemana(corte) {
  semPedida = corte;
  let r = ST.cache.get(corte);
  if (!r) { r = await ST.G.lerRetrato(corte); if (!r) return; ST.cache.set(corte, r); }
  if (semPedida !== corte) return;
  ST.retrato = r;
  $("#selSemana").value = corte;
  $("#vazio").hidden = true; $("#painel").hidden = false;
  desenharPainel();
  garantirFonte().then(() => ST.aba === "painel" && desenharCurvas());   // curva mensal: cronograma vigente
  if (ST.aba === "meses") desenharJanela({ retrato: r });
  if (ST.aba === "relatorio") abrirRelatorio();
  if (ST.aba === "prog") { ST.prog = null; abrirProgramacao(); }
  if (ST.aba === "fin") { ST.compBm = null; abrirFinanceiro(); }
  if (ST.aba === "efetivo") { ST.mesEf = null; abrirEfetivo(); }
  if (ST.aba === "ppt") abrirPpt();
}

/* ======================================================================= programação */
// programação "da semana" do retrato = a que começa no dia do corte (a semana que se abre)
function abrirProgramacao() {
  const lista = Object.keys(ST.indice?.programacoes || {}).sort().reverse();
  $("#pVazio").hidden = !!lista.length; $("#pConteudo").hidden = !lista.length;
  if (!lista.length) return;
  $("#selProg").innerHTML = lista.map((i) => { const p = ST.indice.programacoes[i];
    return `<option value="${i}">${fBR(i)} a ${fBR(p.fim)}</option>`; }).join("");
  const alvo = ST.prog?.inicio && lista.includes(ST.prog.inicio) ? ST.prog.inicio
    : (ST.retrato && progDoCorte(lista, ST.retrato.corte)) ?? lista[lista.length - 1];
  carregarProgramacao(alvo);
}
async function carregarProgramacao(inicio) {
  $("#selProg").value = inicio;
  const p = await progDe(inicio); if (!p) return;
  ST.prog = p;
  desenharProg();
}
const desenharProg = () => desenharProgramacao({ prog: ST.prog, indice: ST.indice, retrato: ST.retrato, aoMarcar: () => {
  ST.ppcPend.add(ST.prog.inicio); mostrarPpcPend(); desenharProg();
}, aoTodas: repetirGrupos });
async function progDe(inicio) {
  const p = ST.progs.get(inicio) ?? await ST.G.lerProgramacao(inicio); if (p) ST.progs.set(inicio, p);
  return p;
}
/** Os grupos da semana aberta nas outras semanas publicadas; nada é gravado até o Salvar PPC. */
async function repetirGrupos() {
  const de = ST.prog; $("#pPpcMsg").textContent = "Procurando as mesmas atividades nas outras semanas…";
  try { for (const i of Object.keys(ST.indice?.programacoes || {})) if (i !== de.inicio && copiarGrupos(de, await progDe(i))) ST.ppcPend.add(i); mostrarPpcPend(); }
  catch (e) { mostrarPpcPend(); $("#pPpcMsg").textContent += " Não foi possível ler todas as semanas: " + (e.message || e); }
}
/** Planilha nova: repete os grupos da mesma semana já publicada ou, se não houver, os da mais recente antes dela. */
async function herdarGrupos(prog) {
  for (const i of Object.keys(ST.indice?.programacoes || {}).filter((i) => i <= prog.inicio).sort().reverse().slice(0, 3)) if (copiarGrupos(await progDe(i), prog)) return;
}
function mostrarPpcPend() {
  const l = [...ST.ppcPend].sort();
  $("#pSalvarPpc").hidden = !l.length;
  $("#pPpcMsg").textContent = l.length ? `Marcação não salva: semana de ${l.map(fBR).join(", ")}.` : "";
}
/** Grava as programações com marcações S/N pendentes, de todas as semanas (o PPC vai junto para o índice). */
async function salvarPpc() {
  const b = $("#pSalvarPpc"); b.disabled = true; $("#pPpcMsg").textContent = "Salvando…";
  let erro = null;
  for (const i of [...ST.ppcPend]) {
    ST.ppcPend.delete(i);             // antes de gravar: marcação feita durante a gravação volta a ficar pendente
    try { await ST.G.publicarProgramacao(ST.progs.get(i)); } catch (e) { ST.ppcPend.add(i); erro = e; }
  }
  try { ST.indice = await ST.G.lerIndice(); listarProgramacoes(); desenharProg(); } catch (e) { erro ||= e; }
  mostrarPpcPend();
  if (erro) $("#pPpcMsg").textContent = "Não foi possível salvar: " + (erro.message || erro);
  else if (!ST.ppcPend.size) $("#pPpcMsg").textContent = "Salvo.";
  b.disabled = false;
}

function listarDocumentos() {
  const ms = Object.entries(ST.indice?.medicoes || {}).sort((a, b) => b[0].localeCompare(a[0]));
  const ef = ST.indice?.efetivo || {};
  const linhas = [
    ...ms.map(([c, m]) => [`BM ${m.numero}`, `competência ${fMesC(c)} · medido ${fMi(m.servicos)} · acumulado ${fP(m.pct)}`, m.arquivo, m.por, "medicoes", c, "medicoes", c]),
    ef.apropriacao && ["Apropriação diária", `${ef.apropriacao.dias} dias até ${fBR(ef.apropriacao.ultimoDia)}`, ef.apropriacao.arquivo, ef.apropriacao.por, "efetivo", "apropriacao", "efetivo", "apropriacao"],
    ef.histograma && ["Histograma previsto", ef.histograma.fonte, ef.histograma.arquivo, ef.histograma.por, "efetivo", "histograma", "efetivo", "histograma"],
    ...revisoes(ST.indice).map((r, i) => [`Controle de projetos rev${r.num}`, `${i ? "histórico" : "vale para os controles"} · ${r.total} documentos · ${r.liberados} liberados${r.ate ? ` · dados até ${fBR(r.ate)}` : ""}`, r.arquivo, r.por, "projetos", "rev" + r.num, "projetos", "rev" + r.num]),
  ].filter(Boolean);
  $("#fDocs").innerHTML = linhas.length ? `<thead><tr><th>Documento</th><th>Conteúdo</th><th>Arquivo</th><th>Publicado por</th><th></th></tr></thead><tbody>`
    + linhas.map((l, i) => `<tr><td>${esc(l[0])}</td><td>${esc(l[1])}</td><td class="muted">${esc(l[2] || "")}</td><td class="muted">${esc(l[3] || "")}</td><td><button class="btn sec sm" data-remd="${i}">Remover</button></td></tr>`).join("") + "</tbody>"
    : `<tbody><tr><td class="muted">Nenhum ainda.</td></tr></tbody>`;
  $("#fDocs").querySelectorAll("[data-remd]").forEach((b) => b.onclick = async () => {
    const l = linhas[+b.dataset.remd];
    if (!confirm(`Remover ${l[0]} (${l[1]})?`)) return;
    b.disabled = true;
    try { if (l[4] === "projetos") await removerRevisao(+l[5].slice(3)); else await ST.G.removerDocumento(l[4], l[5], { chave: l[6], sub: l[7] }); ST.docs.delete(l[4] + "/" + l[5]); ST.indice = await ST.G.lerIndice(); preencherSemanas(); }
    catch (e) { alert("Não foi possível remover: " + (e.message || e)); b.disabled = false; }
  });
}

/** Tirar a revisão mais nova devolve o comando à anterior. */
async function removerRevisao(num) {
  const R = revisoes(await ST.G.lerIndice()), eraNova = R[0]?.num === num, ant = eraNova && R[1] ? await ST.G.lerDocumento("projetos", "rev" + R[1].num) : null;
  await ST.G.removerProjetos(num, eraNova, ant && [ant, await coresDosControles(ant)]);
}

function listarProgramacoes() {
  const ps = Object.entries(ST.indice?.programacoes || {}).sort((a, b) => b[0].localeCompare(a[0]));
  $("#fProgs").innerHTML = ps.length ? `<thead><tr><th>Período</th><th class="num">Atividades</th><th class="num">Concluídas</th><th class="num">PPC</th><th>Arquivo</th><th>Publicado por</th><th></th></tr></thead><tbody>`
    + ps.map(([i, p]) => `<tr><td>${fBR(i)} a ${fBR(p.fim)}</td><td class="num">${p.programadas}</td>
      <td class="num">${p.ppc == null ? "—" : `${p.concluidas} S · ${p.nao} N`}</td><td class="num">${p.ppc == null ? "não apurado" : fP(p.ppc)}</td>
      <td class="muted">${esc(p.arquivo || "")}</td><td class="muted">${esc(p.por || "")}</td><td><button class="btn sec sm" data-remp="${i}">Remover</button></td></tr>`).join("") + "</tbody>"
    : `<tbody><tr><td class="muted">Nenhuma ainda.</td></tr></tbody>`;
  $("#fProgs").querySelectorAll("[data-remp]").forEach((b) => b.onclick = async () => {
    const i = b.dataset.remp;
    if (!confirm(`Remover a programação de ${fBR(i)}?`)) return;
    b.disabled = true;
    try { await ST.G.removerProgramacao(i); ST.progs.delete(i); ST.ppcPend.delete(i); mostrarPpcPend(); if (ST.prog?.inicio === i) ST.prog = null; ST.indice = await ST.G.lerIndice(); preencherSemanas(); }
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
  return o;
}

/** Impacto no desvio do contrato, em centésimos de % (js/calculos.js: impactos). */
const centesimos = (m) => Math.round((m.acReal - m.acPrev) * m.peso * 1e4) || 0;

/** Farol: cor + ícone + texto (nunca só a cor). */
function farol(v) {
  if (v == null) return `<span class="farol neutro" title="sem previsto até aqui">–</span>`;
  if (v >= -0.005) return `<span class="farol bom" title="no previsto ou acima">✓</span>`;
  if (v >= -0.10) return `<span class="farol atencao" title="até 10% abaixo do previsto">!</span>`;
  return `<span class="farol critico" title="mais de 10% abaixo do previsto">✕</span>`;
}

/* séries de um conjunto de grupos da EAP nos índices de semana do retrato. Do próprio retrato quando todos os
   grupos estão nele (níveis 1 a 3); senão, do cronograma vigente (qualquer nível), com o realizado cortado na
   semana do retrato. */
function grupoDe(r, paths, nome) {
  if (!paths.length) return r.grupos[0];
  const gm = r._mapa ??= new Map(r.grupos.map((g) => [g.path, g]));
  const ref = r.semana - 1;
  if (paths.every((p) => gm.has(p))) {
    if (paths.length === 1) return gm.get(paths[0]);
    const so = (k) => { const out = []; for (const p of paths) gm.get(p)[k].forEach((v, i) => (out[i] = (out[i] || 0) + v)); return Array.from(out, (v) => v || 0); };
    return { path: paths.join("|"), nome, nivel: 0, prev: so("prev"), real: so("real"), tend: so("tend") };
  }
  const F = fonteAtual(); if (!F) return null;
  const S = somar(F, paths), off = Math.round((isoParaDia(r.s0) - F.s0) / 7);
  const v = (a, i) => a[i + off] || 0;
  return { path: paths.join("|"), nome, nivel: 0,
    prev: Array.from({ length: r.nSem }, (_, i) => v(S.sem.prev, i)),
    real: Array.from({ length: ref + 1 }, (_, i) => v(S.sem.real, i)),
    tend: Array.from({ length: r.nSem }, (_, i) => (i <= ref || i + off <= F.ref ? v(S.sem.real, i) : v(S.sem.tend, i))) };
}
/** null se a EAP do retrato é a vigente; senão, função que acha no retrato um grupo da EAP vigente (mapaEap). */
function eapMudou(r) {
  const F = fonteAtual(); if (!F) return null;
  if (r._eap?.F !== F) r._eap = { F, m: mapaEap(r, F) };
  return r._eap.m;
}
/** Caminhos do recorte no retrato; null se algum grupo não existia naquela semana. */
function recorteNoRetrato(r) {
  const m = eapMudou(r), ps = m ? efetivos().map(m) : efetivos();
  return ps.includes(null) ? null : ps;
}
const recorteG = (r) => { const ps = recorteNoRetrato(r); return ps && grupoDe(r, ps, nomeRecorte()); };
/** Filhos de um grupo na tabela da EAP: do cronograma vigente (todos os níveis) ou, sem ele ou se a EAP
    mudou desde aquela semana, do retrato (até o nível 3): posição igual pode ser outra frente. */
function filhosEap(r, p) {
  const F = fonteAtual();
  if (F?.nos.has(p) && !eapMudou(r)) return F.nos.get(p).filhos.filter((f) => F.nos.get(f).peso > 0).map((f) => ({ path: f, nome: F.nos.get(f).nome }));
  const nv = p ? p.split(",").length + 1 : 1;
  return nv > 3 ? [] : r.grupos.filter((g) => g.nivel === nv && (p === "" || g.path.startsWith(p + ",")) && soma(g.prev) > 0);
}
/** Atividades do cronograma vigente no recorte (para término e contagens). */
const ativRecorte = () => { const F = fonteAtual(); return F ? F.ativ.filter((a) => dentro(a[F.C.eap])) : null; };

function desenharPainel() {
  const r = ST.retrato, k = r.kpis, ref = r.semana - 1, rec = recorteAtivo();
  $("#fonte").textContent = `Semana de ${fDataC(semIni(r, ref))} a ${fData(semFim(r, ref))}`;
  const G = recorteG(r), m = G && metricas(r, G);
  $("#pAvisoRec").hidden = !rec || !!m;
  if (!G || !m) return;

  // KPIs (do recorte: percentuais do próprio recorte, como o Power BI filtrado)
  let terminoBL = k.terminoBL, terminoTend = k.terminoTend, ct = k.contagem;
  if (rec) {
    const A = ativRecorte(), F = fonteAtual(), C = F.C, dd = isoParaDia(r.corte);
    const mx = (i) => A.reduce((x, a) => Math.max(x, a[i] ?? -Infinity), -Infinity);
    terminoBL = mx(C.blFim); terminoTend = mx(C.fim);
    ct = { total: A.length, concluidas: 0, andamento: 0, atrasadasFim: 0 };
    for (const a of A) { if (a[C.status] === 2) ct.concluidas++; else if (a[C.status] === 1) ct.andamento++;
      if (a[C.status] !== 2 && a[C.blFim] != null && a[C.blFim] <= dd) ct.atrasadasFim++; }
  }
  const desv = m.acReal - m.acPrev, desvS = m.semReal - m.semPrev, spi = m.acPrev ? m.acReal / m.acPrev : null;
  const atraso = Number.isFinite(terminoTend) && Number.isFinite(terminoBL) ? terminoTend - terminoBL : null;
  const card = (l, v, sub, cls = "") => `<div class="card kpi ${cls}"><span class="l">${l}</span><span class="v">${v}</span><span class="l">${sub}</span></div>`;
  const sinal = (v) => (v == null ? "" : v < -5e-5 ? "neg" : "pos");
  const dv = (v) => `<b class="${sinal(v)}">desvio ${fPP(v)}</b>`;
  const fim = semFim(r, ref);
  $("#kpis").innerHTML = [
    cardDuplo(`Acumulado até ${fData(fim)}`, ["Previsto", fP(m.acPrev)], ["Realizado", fP(m.acReal)],
      `${dv(desv)} · SPI ${spi == null ? "—" : nf(2).format(spi)}${rec ? ` · peso ${fP(m.peso)} do contrato` : ""}`, sinal(desv)),
    cardDuplo(`Semana de ${fDataC(semIni(r, ref))} a ${fData(fim)}`, ["Previsto", fP(m.semPrev)], ["Realizado", fP(m.semReal)], dv(desvS), sinal(desvS)),
    cardDuplo("Término do contrato", ["Previsto (LB)", fData(terminoBL)], ["Tendência", fData(terminoTend)],
      atraso == null ? "" : atraso > 0 ? `<b class="neg">${atraso} dias de atraso</b>` : atraso < 0 ? `<b class="pos">${-atraso} dias adiantado</b>` : "no prazo", atraso > 0 ? "neg" : "pos"),
    card("Atividades concluídas", `${nf(0).format(ct.concluidas)} / ${nf(0).format(ct.total)}`,
      `${ct.andamento} em andamento · ${ct.atrasadasFim} com término da LB vencido`),
  ].join("");

  desenharCurvas();
  desenharEap();
  // grupos de marcos (os marcos têm EAP própria: não se dividem pelo recorte)
  const gm = [...new Set(r.marcos.map((m) => m.grupo))];
  if (!gm.includes(ST.grupoMarcos)) ST.grupoMarcos = gm[0] ?? null;
  $("#selMarcos").innerHTML = gm.map((g) => `<option>${esc(g)}</option>`).join("") + `<option value="*">Todos</option>`;
  $("#selMarcos").value = ST.grupoMarcos ?? "*";
  desenharMarcos();
  desenharImpacto();
}

/** Semanas em volta do corte (2 fechadas + 2 à frente) de um grupo do retrato: LB, realizado e desvio. */
function semanasDe(r, g) {
  const P = soma(g.prev) || 1, ref = r.semana - 1, out = [];
  for (let i = ref - 1; i <= ref + 2; i++) {
    if (i < 0 || i >= r.nSem) continue;
    const lb = (g.prev[i] || 0) / P, re = i <= ref ? (g.real[i] || 0) / P : null;
    out.push({ fim: semFim(r, i), lb, real: re, desv: re == null ? null : re - lb });
  }
  return out;
}

function desenharCurvas() {
  const r = ST.retrato;
  if (!r || $("#tab-painel").classList.contains("on") === false) return;
  const g = recorteG(r); if (!g) return;
  const P = soma(g.prev), ref = r.semana - 1, c = COR(), rec = recorteAtivo();
  $("#tCurva").textContent = `Curva de avanço — ${rec ? g.nome : "contrato"}`;
  $("#cvSemanas").innerHTML = semanasHtml(semanasDe(r, g));
  document.querySelectorAll("#cvModo button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.m === ST.modoCurva)));
  // mensal: do cronograma vigente (qualquer recorte) ou, em semanas antigas, do retrato (só o contrato)
  const F = fonteAtual(), vig = F && isoParaDia(r.corte) === F.corte;
  const M = ST.modoCurva !== "mes" ? null : vig ? serieMensal(F, somar(F, efetivos())) : !rec ? mensalDoRetrato(r) : null;
  $("#cvAvisoMes").hidden = !(ST.modoCurva === "mes" && !M);
  if (M) legenda($("#legCurva"), desenharMensal($("#gCurva"), M, c));
  else {
    const ac = (a, ate) => { let s = 0; return Array.from({ length: r.nSem }, (_, i) => (i > ate ? null : (s += a[i] || 0) / P)); };
    const prev = aparar(ac(g.prev, r.nSem)), real = aparar(ac(g.real, ref));
    const tendT = aparar(ac(g.tend, r.nSem).map((v, i) => (i < ref ? null : v)));   // tendência a partir do corte
    const series = [
      { nome: "LB", cor: c.prev, vals: prev },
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
      ticks: meses.filter((_, j) => j % passo === 0).map((i) => ({ i, rot: fMes(semFim(r, i)) })),
      rotX: (i) => `Semana de ${fDataC(semIni(r, i))} a ${fData(semFim(r, i))}`,
      marcaI: ref, marcaRot: `corte ${fDataC(semFim(r, ref))}`,
    });
  }

  // avanço semanal: 12 semanas fechadas + 4 à frente (previsto)
  const i0 = Math.max(0, ref - 11), i1 = Math.min(r.nSem - 1, ref + 4);
  const cats = [], vp = [], vr = [];
  for (let i = i0; i <= i1; i++) {
    cats.push({ rot: fDataC(semFim(r, i)), dica: `Semana de ${fDataC(semIni(r, i))} a ${fData(semFim(r, i))}` });
    vp.push((g.prev[i] || 0) / P); vr.push(i <= ref ? (g.real[i] || 0) / P : null);
  }
  const sS = [{ nome: "LB", cor: c.prev, vals: vp, barra: true }, { nome: "Realizado", cor: c.real, vals: vr, barra: true }];
  $("#tSemanal").textContent = `% do ${recorteAtivo() ? "recorte" : "contrato"} por semana · cada coluna leva a data do fim da semana`;
  legenda($("#legSemanal"), sS);
  colunas($("#gSemanal"), { cats, series: sS, fmtY: (v) => fP(v, v === 0 ? 0 : 2), marcaCat: ref - i0 });
}

function desenharEap() {
  const r = ST.retrato, ef = recorteNoRetrato(r);
  const raiz = recorteG(r); if (!raiz) return;
  // filhos da raiz: sem recorte, o nível 1; com 1 grupo, os filhos dele; com vários, os próprios grupos
  const filhosRaiz = !ef.length ? filhosEap(r, "") : ef.length === 1 ? filhosEap(r, ef[0]) : ef.map((p) => ({ path: p, nome: (r.grupos.find((g) => g.path === p) || fonteAtual().nos.get(p)).nome }));
  const linhaHtml = (g, nivel, filhos, imp) => {
    const m = metricas(r, g); if (!m) return ""; imp ??= centesimos(m);
    const fs = filhos ?? filhosEap(r, g.path), temFilhos = nivel > 0 && fs.length > 0, aberto = ST.abertos.has(g.path);
    const nome = `<span class="nivel" style="--n:${nivel}">${temFilhos ? `<b class="seta">${aberto ? "▾" : "▸"}</b>` : `<b class="seta"></b>`}${esc(g.nome)}</span>`;
    let h = `<tr class="${nivel === 0 ? "total" : `n${nivel}`}${temFilhos ? " click" : nivel ? " fim" : ""}" ${temFilhos ? ' tabindex="0"' : ""} data-p="${esc(g.path)}">
      <td>${nome}</td>
      <td class="num">${fP(m.mesReal)}</td><td class="num">${fRel(m.mesDesv)}</td>
      <td class="num sep">${fP(m.semPrev)}</td><td class="num">${fP(m.semReal)}</td><td class="num ${m.semReal < m.semPrev - 5e-5 ? "neg" : ""}">${fPP(m.semReal - m.semPrev)}</td><td class="num"><span class="cf">${farol(m.semDesv)}<span>${fRel(m.semDesv)}</span></span></td>
      <td class="num sep">${fP(m.acPrev)}</td><td class="num">${fP(m.acReal)}</td><td class="num ${m.acReal < m.acPrev - 5e-5 ? "neg" : ""}">${fPP(m.acReal - m.acPrev)}</td><td class="num"><span class="cf">${farol(m.acDesv)}<span>${fRel(m.acDesv)}</span></span></td><td class="num imp ${imp < 0 ? "neg" : ""}">${fPP(imp / 1e4)}</td></tr>`;
    if (aberto || nivel === 0) {
      const gs = fs.map((f) => { const gf = f.prev ? f : grupoDe(r, [f.path], f.nome); return gf && { ...gf, path: f.path, nome: f.nome }; }).filter((x) => x && metricas(r, x));
      const is = impactos(imp, gs.map((x) => metricas(r, x))); gs.forEach((x, i) => (h += linhaHtml(x, nivel + 1, null, is[i])));
    }
    return h;
  };
  const m0 = metricas(r, raiz);
  $("#tEap").innerHTML = `<thead>
    <tr><th rowspan="2">EAP</th><th colspan="2" class="c">Mês anterior (acum.)${m0?.mesFim ? ` · até ${fDataC(m0.mesFim)}` : ""}</th>
      <th colspan="4" class="c sep">Semana até ${fDataC(semFim(r, r.semana - 1))}</th><th colspan="5" class="c sep">Acumulado até ${fDataC(semFim(r, r.semana - 1))}</th></tr>
    <tr><th class="num">Realizado</th><th class="num">Desv. rel.</th><th class="num sep">Previsto</th><th class="num">Realizado</th><th class="num">Desvio</th><th class="num">Desv. rel.</th>
      <th class="num sep">Previsto</th><th class="num">Realizado</th><th class="num">Desvio</th><th class="num">Desv. rel.</th><th class="num" title="Desvio × peso do grupo no contrato">Impacto</th></tr></thead><tbody>${linhaHtml({ ...raiz, nome: raiz.path ? raiz.nome : "Contrato" }, 0, filhosRaiz)}</tbody>`;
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
    if (m.blFim != null && m.blFim <= dd) return `<span class="pill bad">LB vencida</span>`;
    return `<span class="pill todo">No prazo</span>`;
  };
  $("#tMarcos").innerHTML = lista.length ? `<thead><tr><th>Marco</th><th class="num">LB</th><th class="num">Tendência / real</th><th>Situação</th></tr></thead><tbody>`
    + lista.map((m) => `<tr><td class="quebra"><span class="muted">${esc(m.id)}</span> ${esc(m.nome)}${m.critica && m.status !== 2 ? ' <span class="pill run" title="caminho crítico">crítico</span>' : ""}</td>
      <td class="num">${fData(m.blFim)}</td><td class="num">${fData(m.fim)}</td><td>${sit(m)}</td></tr>`).join("") + "</tbody>"
    : `<tbody><tr><td class="muted">Sem marcos neste grupo.</td></tr></tbody>`;
}

/** Impacto no desvio. Com recorte, recalculado pelo cronograma vigente só com as atividades do recorte. */
function impactoRecorte(r) {
  const F = fonteAtual(), C = F.C, off = Math.round((isoParaDia(r.s0) - F.s0) / 7), ref = r.semana - 1 + off, T = F.total;
  const ac = new Map(), dd = (ia) => ac.get(ia) ?? (ac.set(ia, { p: 0, r: 0, P: 0 }), ac.get(ia));
  for (const t of ["prev", "real"]) for (const l of F.sem[t]) {
    if (!dentro(F.ativPath[l[0]])) continue;
    const o = dd(l[0]);
    for (let j = 3; j < l.length; j++) { const i = l[2] + j - 3; if (t === "prev") o.P += l[j]; if (i <= ref) o[t === "prev" ? "p" : "r"] += l[j]; }
  }
  const nomeG = (p) => { const pp = String(p).split(",").slice(0, 2).join(","); return F.nos.get(pp)?.nome ?? ""; };
  return [...ac].map(([ia, o]) => { const a = F.ativ[ia];
    return { id: a[C.id], nome: a[C.nome], grupo: nomeG(a[C.eap]), status: a[C.status], desvio: (o.r - o.p) / T, peso: o.P / T,
      acPrev: o.P ? o.p / o.P : 0, acReal: o.P ? o.r / o.P : 0, fim: a[C.fim], blFim: a[C.blFim] }; })
    .filter((x) => x.desvio < -1e-6).sort((a, b) => a.desvio - b.desvio);
}
function desenharImpacto() {
  const r = ST.retrato;
  const neg = (recorteAtivo() && fonteAtual() ? impactoRecorte(r) : r.impacto.filter((x) => x.desvio < 0)).slice(0, 12);
  const max = Math.max(...neg.map((x) => -x.desvio), 1e-9);
  const st = ["não iniciada", "em andamento", "concluída"];
  $("#tImpacto").innerHTML = neg.length ? `<thead><tr><th>Atividade</th><th class="num">Previsto</th><th class="num">Real</th><th class="num">Impacto</th></tr></thead><tbody>`
    + neg.map((x) => `<tr title="${esc(x.grupo)} · ${st[x.status]} · peso ${fP(x.peso, 3)} do contrato · término ${fData(x.fim)} (LB ${fData(x.blFim)})">
      <td class="quebra"><span class="muted">${esc(x.id)}</span> ${esc(x.nome)}<div class="muted peq">${esc(x.grupo)} · ${st[x.status]}</div></td>
      <td class="num">${fP(x.acPrev, 0)}</td><td class="num">${fP(x.acReal, 0)}</td>
      <td class="num"><span class="barrinha" style="--w:${-x.desvio / max}"></span>${fPP(x.desvio, 2)}</td></tr>`).join("") + "</tbody>"
    : `<tbody><tr><td class="muted">Nenhuma atividade atrás do previsto.</td></tr></tbody>`;
}

/* ======================================================================= fechar semana */
const FX = { arquivos: [], cron: null, retrato: null };
const P6 = ["activities", "wbs", "eps", "resources", "baselines", "prev", "real", "tend", "saldo", "quantidades?"];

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
        } else if (abaSuprimentos(nomes)) {
          const aba = abaSuprimentos(nomes);
          a.doc = lerSuprimentos(XLSX.read(buf, { type: "array", cellDates: true, sheets: [aba] }), XLSX, aba, f.name); a.tipo = "suprimentos";
        } else if (abasLookahead(nomes)) {
          const abas = abasLookahead(nomes);
          const F = await garantirFonte();   // datas das atividades com ID do P6 ficam só no cronograma
          a.doc = lerLookahead(XLSX.read(buf, { type: "array", cellDates: true, sheets: abas }), XLSX, abas, f.name, F && new Set(F.ativ.map((x) => x[F.C.id]))); a.tipo = "lookahead";
        } else if (abaProjetos(nomes)) {
          const aba = abaProjetos(nomes), d = new Date(f.lastModified);
          a.doc = lerProjetos(XLSX.read(buf, { type: "array", cellDates: true, sheets: [aba] }), XLSX, aba, f.name,
            `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`); a.tipo = "projetos";
        } else if (/controle de projetos/i.test(f.name)) {   // recusa já: ler a pasta inteira à procura de outro tipo leva muito tempo
          throw new Error("Projetos: formato antigo, sem as abas RESUMO e STATUS PLANAVE (é lido a partir da rev03)");
        } else if (ehApropriacao(nomes)) {
          a.doc = lerApropriacao(XLSX.read(buf, { type: "array", cellDates: true }), XLSX, f.name); a.tipo = a.doc ? "apropriacao" : null;
        } else {
          a.prog = lerProgramacao(XLSX.read(buf, { type: "array", cellDates: true }), XLSX, f.name);
          if (a.prog) { a.tipo = "programacao"; await herdarGrupos(a.prog); }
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
    : a.tipo === "suprimentos" ? `<b>Plano de suprimentos</b> <span class="muted">${a.doc.itens.length} itens · aba ${esc(a.doc.aba)}${a.doc.atualizado ? " · atualizado em " + fBR(a.doc.atualizado) : ""}</span>`
    : a.tipo === "lookahead" ? `<b>Six Week Look Ahead</b> <span class="muted">reunião de ${fBR(a.doc.reuniao)} · ${a.doc.ativ.length} atividades no horizonte · ${a.doc.abertas.length} restrições abertas</span>`
    : a.tipo === "projetos" ? `<b>Controle de projetos</b> <span class="muted">rev${a.doc.num} · ${contar(a.doc).total} documentos${a.doc.ate ? ` · dados até ${fBR(a.doc.ate)}` : ""}</span>`
    : a.tipo === "apropriacao" ? `<b>Apropriação diária</b> <span class="muted">${a.doc.nDias} dias · até ${fBR(a.doc.ultimoDia)}</span>`
    : a.tipo === "histograma" ? `<b>Histograma previsto</b> <span class="muted">${a.doc.funcoes.length} funções · ${esc(a.doc.fonte)}</span>`
    : `<span class="erro">${esc(a.erro || "não reconhecido")}</span>`;
  const reconhecido = (a, i) => a.fixo ? rotDoc(a)
    : `<select data-i="${i}" aria-label="Reconhecido como: ${esc(a.nome ?? "")}"><option value="">(ignorar)</option>${tipos.map((t) => `<option value="${t}"${a.tipo === t ? " selected" : ""}>${esc(NOMES_TIPO[t])}</option>`).join("")}</select>`;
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
    for (const a of FX.docs) if (a.tipo === "apropriacao") {
      a.lido ??= a.doc;
      const j = juntarMeses(a.lido, ST.indice?.efetivo?.apropriacao ? await ST.G.lerDocumento("efetivo", "apropriacao") : null);
      a.doc = j.doc; a.mantidos = j.mantidos;
    }
    // projetos: a mais nova primeiro, para as antigas do mesmo envio já entrarem como histórico
    const proj = FX.docs.filter((a) => a.tipo === "projetos").sort((a, b) => b.doc.num - a.doc.num);
    const dupla = proj.find((a, i) => i && a.doc.num === proj[i - 1].doc.num);
    if (dupla) throw new Error(`Há dois arquivos da rev${dupla.doc.num} do controle de projetos: tire um da lista.`);
    FX.docs = [...FX.docs.filter((a) => a.tipo !== "projetos"), ...proj];
    for (const a of proj) a.rev = avisosRevisao(a.doc, revisoes({ projetos: { ...ST.indice?.projetos, ...Object.fromEntries(proj.filter((b) => b !== a).map((b) => ["rev" + b.doc.num, resumoProjetos(b.doc)])) } }));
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
    const antes = Object.keys(ST.indice?.semanas || {}).filter((c) => c < FX.retrato.corte).sort().pop();
    FX.conf = conferirSemana(FX.cron, FX.retrato, antes ? ST.cache.get(antes) ?? await ST.G.lerRetrato(antes) : null);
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
  $("#fPublicar").disabled = !!(r && FX.conf.erros.length);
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
    if (semId) avisos.push(`${semId} ${semId === 1 ? "linha" : "linhas"} sem ID P6.`);
    if (foraJanela) avisos.push(`${foraJanela} ${foraJanela === 1 ? "linha" : "linhas"} com ID P6 fora da janela de 4 meses do cronograma (conferir o ID).`);
    const pp = p.ppc, grupos = [...new Set((p.semana?.itens || []).map((x) => x.grupo).filter(Boolean))];
    return `<h3 class="sub-graf">Programação semanal${p.numero ? " S" + p.numero : ""} <span class="muted">${esc(p.arquivo)}</span></h3>
    <div class="grid kpis">
      <div class="card kpi"><span class="l">Semana (W0)</span><span class="v">${fBR(p.inicio)}</span><span class="l">a ${fBR(p.fim)} · emitida em ${fBR(p.emissao)}</span></div>
      <div class="card kpi"><span class="l">Atividades programadas</span><span class="v">${pp?.programadas ?? 0}</span><span class="l">${grupos.length ? `agrupadas: ${esc(grupos.join(", "))} · ` : ""}${p.lookahead ? p.lookahead.itens.length + " nas duas semanas seguintes" : "sem aba W1-W2"}</span></div>
      <div class="card kpi"><span class="l">PPC</span><span class="v">${pp?.ppc == null ? "não apurado" : fP(pp.ppc)}</span><span class="l">${pp ? `${pp.concluidas} S · ${pp.nao} N · ${pp.pendentes} sem resposta` : ""}</span></div>
      <div class="card kpi"><span class="l">Espaço no banco</span><span class="v peq">${tam(p)}</span><span class="l">uma por semana, fica no histórico</span></div>
    </div>${avisos.length ? `<div class="info aviso">${avisos.map(esc).join("<br>")}</div>` : ""}`;
  }).join("");
}

function previaDocs(tam) {
  const kpi = (l, v, sub) => `<div class="card kpi"><span class="l">${l}</span><span class="v">${v}</span><span class="l">${sub}</span></div>`;
  const mi = (v) => (v == null ? "—" : "R$ " + nf(2).format(v / 1e6) + " mi");
  return (FX.docs || []).map(({ tipo, doc: d, mantidos, rev }) => {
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
    if (tipo === "suprimentos") {
      const hoje = new Date().toISOString().slice(0, 10), s = situacaoSuprimentos(d, hoje, hoje);
      return `<h3 class="sub-graf">Plano de suprimentos <span class="muted">${esc(d.arquivo)} · aba ${esc(d.aba)}</span></h3><div class="grid kpis">
        ${kpi("Itens no plano", nf(0).format(s.total), d.atualizado ? `atualizado em ${fBR(d.atualizado)}` : "sem data de atualização")}
        ${kpi("Entregues", nf(0).format(s.porEtapa[6]), `${nf(0).format(s.porEtapa[4] + s.porEtapa[5])} contratados ou em fabricação`)}
        ${kpi("Ainda sem contrato", nf(0).format(s.porEtapa.slice(0, 4).reduce((a, b) => a + b, 0)), `${nf(0).format(s.porEtapa[3])} em contratação`)}
        ${kpi("Espaço no banco", tam(d), "substitui o plano anterior")}</div>`;
    }
    if (tipo === "projetos") {
      const c = contar(d), avisos = [...rev.textos, ...d.avisos];
      return `<h3 class="sub-graf">Controle de projetos rev${d.num} <span class="muted">${esc(d.arquivo)}</span></h3><div class="grid kpis">
        ${kpi("Documentos", nf(0).format(c.total), `${c.cancelados} cancelados fora das contas`)}
        ${kpi("Emitidos", nf(0).format(c.emitidos), `${c.por.analise} em análise · ${c.por.revisao} em revisão · ${c.por.semobj} sem objeções`)}
        ${kpi("Liberados para construção", nf(0).format(c.por.liberado), "pela situação da Planave")}
        ${kpi("Dados até", d.ate ? fBR(d.ate) : "—", "última emissão ou retorno")}
        ${kpi("Espaço no banco", tam(d), "uma por revisão")}</div>
        ${avisos.length ? `<div class="info aviso">${avisos.map(esc).join("<br>")}</div>` : ""}`;
    }
    if (tipo === "lookahead") {
      const T = d.totais, ja = ST.indice?.lookahead?.[d.reuniao];
      return `<h3 class="sub-graf">Six Week Look Ahead <span class="muted">${esc(d.arquivo)}</span></h3><div class="grid kpis">
        ${kpi("Reunião", fBR(d.reuniao), `W1 a W6: ${fBR(d.semanas[2].ini)} a ${fBR(d.semanas[7].fim)}`)}
        ${kpi("Atividades no horizonte", nf(0).format(d.ativ.length), `de ${nf(0).format(T.ativ)} na planilha · ${nf(0).format(T.bloq)} bloqueadas`)}
        ${kpi("Restrições", nf(0).format(T.rest), `${nf(0).format(d.abertas.length)} abertas · IRR ${fP(T.conc ? T.noPrazo / T.conc : null, 0)}`)}
        ${kpi("Espaço no banco", tam(d), "uma por reunião")}</div>
        ${ja ? `<div class="info aviso">Já existe a 6WLA da reunião de ${fBR(d.reuniao)}: ela será substituída.</div>` : ""}`;
    }
    if (tipo === "apropriacao") {
      const u = d.ultimo, nf0 = (v) => nf(0).format(v ?? 0);
      return `<h3 class="sub-graf">Apropriação diária <span class="muted">${esc(d.arquivo)} · só contagens, sem nomes</span></h3><div class="grid kpis">
        ${kpi("Período", `${d.nDias} dias no arquivo`, `${fBR(d.primeiroDia)} a ${fBR(u[0])}`)}
        ${kpi(`Último dia (${fBR(u[0])})`, nf0(u[1] + u[2] + u[3]), `presentes: ${nf0(u[1])} MOI · ${nf0(u[2])} MOD · ${nf0(u[3])} terceirizados · ${nf0(u[4])} afastados`)}
        ${kpi("Funções", nf0(Object.keys(d.nomesFuncao).length), `${Object.keys(d.meses).length} meses`)}
        ${kpi("Espaço no banco", tam(d), "substitui a anterior")}</div>
        ${mantidos?.length ? `<div class="info aviso">O arquivo não traz ${mantidos.map(fMesC).join(", ")}: ${mantidos.length > 1 ? "esses meses continuam como já estavam publicados" : "esse mês continua como já estava publicado"}.</div>` : ""}`;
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
  if (ult && r.corte < ult) avisos.push(`O corte (${fBR(r.corte)}) é anterior à última publicação (${fBR(ult)}): só o retrato desta semana será gravado; o cronograma vigente continua o mais novo.`);
  return `<h3 class="sub-graf">Cronograma (P6)</h3>
    <div class="grid kpis">
      <div class="card kpi"><span class="l">Projeto</span><span class="v peq">${esc(c.projeto.nome)}</span><span class="l">${esc(c.projeto.id)}</span></div>
      <div class="card kpi"><span class="l">Data de corte</span><span class="v">${fBR(r.corte)}</span><span class="l">fonte: ${esc(c.projeto.origemCorte)}</span></div>
      <div class="card kpi"><span class="l">LB acumulada</span><span class="v">${fP(k.lbAcum)}</span><span class="l">${esc(c.projeto.baseline || "")}</span></div>
      <div class="card kpi"><span class="l">Realizado acumulado</span><span class="v">${fP(k.realAcum)}</span><span class="l">desvio ${fPP(k.desvAcum)} · SPI ${nf(2).format(k.spi)}</span></div>
      <div class="card kpi"><span class="l">Conteúdo</span><span class="v peq">${nf(0).format(c.ativ.length)} atividades</span><span class="l">${c.recursos.length} recursos · previsto do ${esc(c.prevDe)}</span></div>
      <div class="card kpi"><span class="l">Espaço no banco</span><span class="v peq">${tam({ a: c.ativ, q: c.q, e: c.eap })}</span><span class="l">cronograma (substitui o anterior) + retrato ${tam(r)}</span></div>
    </div>
    ${FX.conf.erros.length ? `<div class="info aviso"><b class="neg">Não dá para publicar:</b><br>${FX.conf.erros.map(esc).join("<br>")}</div>` : ""}
    ${FX.conf.alertas.length ? `<div class="info aviso"><b class="neg">Confira os arquivos:</b><br>${FX.conf.alertas.map(esc).join("<br>")}</div>` : ""}
    ${avisos.length ? `<div class="info aviso">${avisos.map(esc).join("<br>")}</div>` : ""}`;
}

async function publicar() {
  if (FX.cron && FX.conf.alertas.length && !confirm(`Confira antes de publicar:\n\n${FX.conf.alertas.join("\n\n")}\n\nPublicar assim mesmo?`)) return;
  const troca = (FX.docs || []).filter((a) => a.rev?.foraDeOrdem);
  if (troca.length && !confirm(`${troca.map((a) => a.rev.textos.at(-1)).join("\n\n")}\n\nPublicar assim mesmo?`)) return;
  const b = $("#fPublicar"); b.disabled = true;
  try {
    const info = (a) => ({ nome: a.nome, tipo: a.tipo, tam: a.tam, modificado: new Date(a.data).toISOString() });
    const feito = [];
    if (FX.cron) {
      const arquivos = FX.arquivos.filter((a) => a.tipo && P6.includes(a.tipo)).map(info);
      await ST.G.publicarSemana({ cron: FX.cron, retrato: FX.retrato, arquivos }, (m) => ($("#fProg").textContent = m));
      ST.cache.set(FX.retrato.corte, FX.retrato);
      esquecerFonte(); await garantirFonte();      // o vigente mudou: curvas e A3 usam o novo
      feito.push(`semana até ${fBR(FX.retrato.corte)}`);
    }
    for (const a of FX.progs || []) {
      $("#fProg").textContent = `Gravando a programação de ${fBR(a.prog.inicio)}…`;
      await ST.G.publicarProgramacao(a.prog, info(a));
      ST.progs.set(a.prog.inicio, a.prog); ST.ppcPend.delete(a.prog.inicio); mostrarPpcPend();
      feito.push(`programação de ${fBR(a.prog.inicio)} a ${fBR(a.prog.fim)}`);
    }
    for (const a of FX.docs || []) {
      const d = a.doc;
      $("#fProg").textContent = `Gravando ${a.nome}…`;
      if (a.tipo === "medicao") { await ST.G.publicarDocumento("medicoes", d.competencia, d, { chave: "medicoes", sub: d.competencia, resumo: resumoMedicao(d) }, info(a)); feito.push(`BM ${d.numero}`); }
      if (a.tipo === "apropriacao") { await ST.G.publicarDocumento("efetivo", "apropriacao", d, { chave: "efetivo", sub: "apropriacao", resumo: { arquivo: d.arquivo, ultimoDia: d.ultimoDia, dias: d.nDias } }, info(a)); feito.push("apropriação"); }
      if (a.tipo === "suprimentos") { await ST.G.publicarDocumento("suprimentos", "plano", d, { chave: "suprimentos", resumo: resumoSuprimentos(d) }, info(a)); feito.push("plano de suprimentos"); }
      if (a.tipo === "projetos") {
        const nova = revisoes(await ST.G.lerIndice())[0], manda = !nova || d.num >= nova.num;      // relê: só a mais nova muda os controles
        await ST.G.publicarProjetos(d, resumoProjetos(d), manda ? await coresDosControles(d) : null, info(a)); feito.push(`projetos rev${d.num}`);
      }
      if (a.tipo === "lookahead") { await ST.G.publicarDocumento("lookahead", d.reuniao, d, { chave: "lookahead", sub: d.reuniao, resumo: resumoLookahead(d) }, info(a)); feito.push(`6WLA de ${fBR(d.reuniao)}`); }
      if (a.tipo === "histograma") { await ST.G.publicarDocumento("efetivo", "histograma", d, { chave: "efetivo", sub: "histograma", resumo: { arquivo: d.arquivo, fonte: d.fonte } }, info(a)); feito.push("histograma previsto"); }
      ST.docs.set(a.tipo === "medicao" ? "medicoes/" + d.competencia : a.tipo === "lookahead" ? "lookahead/" + d.reuniao : a.tipo === "suprimentos" ? "suprimentos/plano" : a.tipo === "projetos" ? "projetos/rev" + d.num : "efetivo/" + a.tipo, d);
    }
    ST.indice = await ST.G.lerIndice();
    preencherSemanas();
    if (FX.retrato) await carregarSemana(FX.retrato.corte);
    $("#fProg").innerHTML = `<span class="ok">Publicado: ${esc(feito.join(" e "))}.</span> <a href="#" id="verPainel">Ver no painel</a>`;
    const destino = FX.cron ? "painel" : FX.progs?.length ? "prog" : FX.docs?.some((a) => a.tipo === "medicao") ? "fin" : FX.docs?.some((a) => a.tipo === "suprimentos") ? "relatorio" : FX.docs?.some((a) => a.tipo === "lookahead") ? "wla" : FX.docs?.some((a) => a.tipo === "projetos") ? "proj" : "efetivo";
    $("#verPainel").onclick = (e) => { e.preventDefault(); abrirAba(destino); };
  } catch (e) {
    console.error(e); $("#fProg").innerHTML = `<span class="erro">Falhou: ${esc(e.code === "permission-denied" ? "sem permissão (as regras do Firestore com a coleção gerencial já foram publicadas?)" : e.message || e)}</span>`;
    b.disabled = false;
  }
}
