/* Relatório gerencial A3 — duas folhas A3 deitadas no formato do relatório OPR, montadas com o que o painel já
   tem. Segue a semana escolhida no topo. "Gerar PDF" usa a impressão do navegador (@page A3 landscape em
   css/app.css): escolha "Salvar como PDF".
   Sempre do contrato inteiro. Folha 1: cabeçalho, previsto × realizado (semana e acumulado), curva mensal (formato do Power BI) com a tabela das semanas,
   principais marcos de contrato, avanço por EAP com faróis e pontos de atenção.
   Folha 2: financeiro (BM × LB), histogramas MOI e MOD, programação da semana (PPC), visão de 4 meses e as
   atividades que mais pesam no desvio.
   As folhas têm cores próprias, sempre as do tema claro (é papel). */
import { semanasHtml, desenharMensal } from "./curvas.js";
import { desenharFinanceiro, histogramasEfetivo } from "./visoes2.js";
import { legenda } from "./graficos.js";
import { $, esc, nf, fP, fPP, fRel, fData, fDataC, fBR, fMesC, COR, cardDuplo } from "./util.js";
import { isoParaDia } from "./p6.js";

const st = ["não iniciada", "em andamento", "concluída"];
const farol = (v) => (v == null ? `<span class="farol neutro">–</span>` : v >= -0.005 ? `<span class="farol bom">✓</span>`
  : v >= -0.10 ? `<span class="farol atencao">!</span>` : `<span class="farol critico">✕</span>`);
const bloco = (titulo, corpo, cls = "", extra = "") => `<section class="rl-bloco ${cls}"><h3>${titulo}${extra ? ` <span>${extra}</span>` : ""}</h3><div class="rl-corpo">${corpo}</div></section>`;

function cabecalho(c, folha) {
  return `<header class="rl-cab">
    <div class="rl-marca"><svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#1e3a6e"/><path d="M12 50 C24 49 28 44 33 34 S44 16 54 14" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M12 50 C22 49.5 28 47 33 40" fill="none" stroke="#e06a17" stroke-width="4" stroke-linecap="round"/></svg>
      <div><b>RELATÓRIO GERENCIAL SEMANAL</b><span>Consórcio Santa Dulce</span></div></div>
    <div class="rl-rec"><span>Avanço até</span><b>${fBR(c.r.corte)}</b></div>
    <div class="rl-sem"><b>Semana de ${esc(c.periodo)}</b><span>folha ${folha}/2</span></div>
  </header>`;
}

/** Previsto × realizado da semana e do acumulado, lado a lado, com o desvio. */
function kpisFisico(k) {
  const dv = (v) => `<b class="${v < -5e-5 ? "neg" : "pos"}">desvio ${fPP(v)}</b>`;
  return `<div class="rl-kpis dois">
    ${cardDuplo(`Semana até ${fDataC(k.fimSem)}`, ["Previsto", fP(k.semPrev)], ["Realizado", fP(k.semReal)], dv(k.semReal - k.semPrev), k.semReal < k.semPrev ? "neg" : "pos")}
    ${cardDuplo(`Acumulado até ${fDataC(k.fimSem)}`, ["Previsto", fP(k.acPrev)], ["Realizado", fP(k.acReal)], `${dv(k.acReal - k.acPrev)} · SPI ${k.spi == null ? "—" : nf(2).format(k.spi)}`, k.acReal < k.acPrev ? "neg" : "pos")}
  </div>`;
}

function tabEap(c) {
  return `<table class="rl-tab"><thead><tr><th rowspan="2">Descrição</th><th rowspan="2" class="num">Peso</th><th colspan="2" class="c">Mês anterior (acum.)</th>
      <th colspan="3" class="c">Semana até ${fDataC(c.kpis.fimSem)}</th><th colspan="3" class="c">Acumulado até ${fDataC(c.kpis.fimSem)}</th><th rowspan="2" class="num">Peso × desvio</th></tr>
    <tr><th class="num">Realizado</th><th class="num">Desvio</th><th class="num">Previsto</th><th class="num">Realizado</th><th class="num">Desv. rel.</th><th class="num">Previsto</th><th class="num">Realizado</th><th class="num">Desv. rel.</th></tr></thead>
    <tbody>${c.eap.map(({ nome, nivel, m }) => `<tr class="${nivel === 0 ? "total" : ""}"><td class="quebra" style="padding-left:${4 + nivel * 10}px">${esc(nome)}</td><td class="num">${fP(m.peso)}</td>
      <td class="num">${fP(m.mesReal)}</td><td class="num">${fRel(m.mesDesv)}</td><td class="num">${fP(m.semPrev)}</td><td class="num">${fP(m.semReal)}</td><td class="num">${farol(m.semDesv)}${fRel(m.semDesv)}</td>
      <td class="num">${fP(m.acPrev)}</td><td class="num">${fP(m.acReal)}</td><td class="num">${farol(m.acDesv)}${fRel(m.acDesv)}</td><td class="num">${fRel(m.pesoDesv)}</td></tr>`).join("")}</tbody></table>`;
}

function tabMarcos(c) {
  const dd = isoParaDia(c.r.corte);
  const sit = (m) => {
    if (m.status === 2) return `<span class="rl-pill ok">Concluído</span>`;
    const d = m.fim != null && m.blFim != null ? m.fim - m.blFim : null;
    if (d > 0) return `<span class="rl-pill bad">+${d} d</span>`;
    if (m.blFim != null && m.blFim < dd) return `<span class="rl-pill bad">LB vencida</span>`;
    return `<span class="rl-pill todo">No prazo</span>`;
  };
  return c.marcos.length ? `<table class="rl-tab"><thead><tr><th>Marco</th><th class="num">Planejado</th><th class="num">Tendência / real</th><th>Situação</th></tr></thead><tbody>`
    + c.marcos.map((m) => `<tr><td class="quebra">${esc(m.nome)}</td><td class="num">${fData(m.blFim)}</td><td class="num">${fData(m.fim)}</td><td>${sit(m)}</td></tr>`).join("") + "</tbody></table>"
    : `<p class="rl-vazio">Sem marcos.</p>`;
}

function tabProg(c) {
  const p = c.prog; if (!p?.semana) return `<p class="rl-vazio">Nenhuma programação publicada para a semana.</p>`;
  const sem = p.semana, itens = sem.itens.filter((x) => x.ini || x.fim).slice(0, 16), ppc = p.ppc;
  const conc = (x) => x.concl || "—";
  return `<div class="rl-ppc"><b>${ppc?.ppc == null ? "PPC não apurado" : "PPC " + fP(ppc.ppc, 0)}</b><span>${ppc?.programadas ?? sem.itens.length} programadas${ppc?.ppc == null ? "" : ` · ${ppc.concluidas} concluídas · ${ppc.nao} não`}</span><span>${fBR(p.inicio)} a ${fBR(p.fim)}</span></div>
    <table class="rl-tab"><thead><tr><th>Atividade</th><th>Responsável</th><th class="num">Início</th><th class="num">Término</th><th class="c">Concl.</th></tr></thead><tbody>`
    + itens.map((x) => `<tr><td class="quebra">${esc(x.nome)}</td><td class="quebra">${esc(x.resp || "")}</td><td class="num">${x.ini ? fBR(x.ini).slice(0, 5) : ""}</td><td class="num">${x.fim ? fBR(x.fim).slice(0, 5) : ""}</td><td class="c">${conc(x)}</td></tr>`).join("")
    + `</tbody></table>${sem.itens.length > itens.length ? `<p class="rl-nota">+ ${sem.itens.length - itens.length} atividades na programação completa.</p>` : ""}`;
}

function tabJanela(c) {
  const lista = c.janela; if (!lista.length) return `<p class="rl-vazio">Nada no período.</p>`;
  return `<table class="rl-tab"><thead><tr><th>Atividade</th><th class="num">Início</th><th class="num">Término</th><th class="num">Δ LB</th></tr></thead><tbody>`
    + lista.map((a) => `<tr><td class="quebra">${a.critica ? '<span class="rl-crit" title="caminho crítico">◆</span> ' : ""}${esc(a.nome)}</td><td class="num">${fDataC(a.ini)}</td><td class="num">${fDataC(a.fim)}</td><td class="num ${a.delta > 0 ? "neg" : ""}">${a.delta == null ? "—" : a.delta > 0 ? "+" + a.delta + " d" : a.delta + " d"}</td></tr>`).join("") + "</tbody></table>";
}

function tabImpacto(c) {
  if (!c.impacto.length) return `<p class="rl-vazio">Nenhuma atividade atrás do previsto.</p>`;
  return `<table class="rl-tab"><thead><tr><th>Atividade</th><th class="num">Previsto</th><th class="num">Real</th><th class="num">Impacto</th></tr></thead><tbody>`
    + c.impacto.map((x) => `<tr><td class="quebra">${esc(x.nome)}<div class="rl-nota">${esc(x.grupo)} · ${st[x.status]}</div></td><td class="num">${fP(x.acPrev, 0)}</td><td class="num">${fP(x.acReal, 0)}</td><td class="num neg">${fP(x.desvio, 3)}</td></tr>`).join("") + "</tbody></table>";
}

/** Monta as duas folhas em #rlFolhas e desenha os gráficos. c: contexto montado em app.js. */
export function montarRelatorio(c) {
  const pontos = c.pontos.length ? `<ul class="rl-pontos">${c.pontos.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>`
    : `<p class="rl-vazio">Sem pontos de atenção registrados para esta semana. Use o botão “Pontos de atenção”.</p>`;
  $("#rlFolhas").innerHTML = `
  <article class="folha" id="rlF1">
    ${cabecalho(c, 1)}
    <div class="rl-grade g1">
      ${bloco("Avanço físico", `${kpisFisico(c.kpis)}<div class="rl-sem-tab">${semanasHtml(c.semanas)}</div>`, "a-quadro")}
      ${bloco("Curva de avanço", `<div class="legenda" id="rlLegCurva"></div><div class="rl-graf" id="rlCurva"></div>`, "a-curva", "acumulado mensal · LB × real × tendência")}
      ${bloco("Principais marcos de contrato", tabMarcos(c), "a-marcos")}
      ${bloco("Avanço por EAP", tabEap(c), "a-eap", "desvio relativo = realizado ÷ previsto − 1")}
      ${bloco("Pontos de atenção", pontos, "a-pontos")}
    </div>
  </article>
  <article class="folha" id="rlF2">
    ${cabecalho(c, 2)}
    <div class="rl-grade g2">
      ${bloco("Avanço financeiro", c.fin ? `<div class="rl-kpis" id="rlFinKpis"></div><div class="legenda" id="rlFinLeg"></div><div class="rl-graf" id="rlFin"></div>` : `<p class="rl-vazio">Nenhum boletim de medição publicado.</p>`, "b-fin", c.fin ? `BM até ${fMesC(c.fin.comp)} · contrato inteiro` : "")}
      ${bloco("Histogramas de mão de obra", c.ef ? `<div class="rl-hist"><div><h4>MOI</h4><div class="legenda" id="rlMoiLeg"></div><div class="rl-graf" id="rlMoi"></div></div><div><h4>MOD</h4><div class="legenda" id="rlModLeg"></div><div class="rl-graf" id="rlMod"></div></div></div>` : `<p class="rl-vazio">Nenhuma apropriação publicada.</p>`, "b-hist", c.ef ? `contratados no fim do mês × proposta · contrato inteiro` : "")}
      ${bloco(`Programação de serviços${c.prog ? " · semana até " + fBR(c.prog.fim).slice(0, 5) : ""}`, tabProg(c), "b-prog")}
      ${bloco("Visão 4 meses", tabJanela(c), "b-jan", "abertas no período: críticas e atrasadas primeiro")}
      ${bloco("Atividades que mais pesam no desvio", tabImpacto(c), "b-imp")}
    </div>
  </article>`;
  ajustarEscala();
  // gráficos (cores da folha: sempre as do tema claro)
  const cores = COR($("#rlF1"));
  if (c.mensal) legenda($("#rlLegCurva"), desenharMensal($("#rlCurva"), c.mensal, cores));
  else $("#rlCurva").innerHTML = `<p class="rl-vazio">A curva mensal precisa de uma publicação nova do cronograma com o fQuantidades_Previsto.</p>`;
  if (c.fin) desenharFinanceiro({ retrato: c.r, bm: c.fin.bm, comp: c.fin.comp, alvo: { raiz: $("#rlF2"), kpis: $("#rlFinKpis"), legCurva: $("#rlFinLeg"), curva: $("#rlFin") } });
  if (c.ef) histogramasEfetivo(c.ef.M, c.ef.ap, c.ef.hist, c.ef.ms, c.ef.mes, [$("#rlMoi"), $("#rlMod")], COR($("#rlF2")), [$("#rlMoiLeg"), $("#rlModLeg")]);
}

/** Na tela, a folha (420 mm) é reduzida para caber na largura; na impressão volta ao tamanho real. */
export function ajustarEscala() {
  const v = $("#rlVista"), f = $("#rlFolhas"); if (!v || !f.firstElementChild) return;
  const W = f.firstElementChild.offsetWidth, k = Math.min(1, (v.clientWidth - 2) / W);
  f.style.transform = `scale(${k})`; v.style.height = f.offsetHeight * k + "px";
}

/** Gera o PDF pela impressão do navegador (A3 deitado). */
export function imprimir() {
  const f = $("#rlFolhas"), t = f.style.transform;
  document.documentElement.classList.add("imprimindo-a3");
  f.style.transform = "none";
  const fim = () => { document.documentElement.classList.remove("imprimindo-a3"); f.style.transform = t; ajustarEscala(); removeEventListener("afterprint", fim); };
  addEventListener("afterprint", fim);
  print();
}
