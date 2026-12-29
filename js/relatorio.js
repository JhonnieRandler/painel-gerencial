/* Relatório gerencial A3 — duas folhas A3 deitadas no formato do relatório OPR, montadas com o que o painel já
   tem. Segue a semana escolhida no topo. O botão de PDF baixa as duas folhas prontas (controles/js/relatorio.js).
   Sempre do contrato inteiro. Folha 1: cabeçalho, previsto × realizado (semana e acumulado), curva mensal (formato do Power BI) com a tabela das semanas,
   principais marcos de contrato e avanço por EAP com faróis.
   Folha 2: financeiro (curva previsto × medido), histogramas MOI e MOD, visão de 4 meses em Gantt, programação
   da semana (PPC só quando apurado) e as atividades que mais pesam no desvio.
   As folhas têm cores próprias, sempre as do tema claro (é papel). */
import { desenharMensal } from "./curvas.js";
import { desenharFinanceiro, histogramasEfetivo } from "./visoes2.js";
import { legenda, colunas } from "./graficos.js";
import { $, esc, nf, fP, fPP, fRel, fData, fDataC, fBR, fMesC, COR, cardDuplo } from "./util.js";
import { isoParaDia, semanaObra } from "./p6.js";
import { baixarFolhas } from "../../controles/js/relatorio.js";

const st = ["não iniciada", "em andamento", "concluída"];
const farol = (v) => (v == null ? `<span class="farol neutro">–</span>` : v >= -0.005 ? `<span class="farol bom">✓</span>`
  : v >= -0.10 ? `<span class="farol atencao">!</span>` : `<span class="farol critico">✕</span>`);
const bloco = (titulo, corpo, cls = "", extra = "") => `<section class="rl-bloco ${cls}"><h3>${titulo}${extra ? ` <span>${extra}</span>` : ""}</h3><div class="rl-corpo">${corpo}</div></section>`;

function cabecalho(c, folha) {
  return `<header class="rl-cab">
    <div class="rl-marca"><img src="img/logo-csd.png?v=3" alt="Consórcio Santa Dulce">
      <div><b>RELATÓRIO GERENCIAL SEMANAL</b></div></div>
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

/** EAP enxuta para os gerentes: ritmo da semana, posição acumulada (com o ícone do desvio relativo) e o impacto de cada
    disciplina no contrato (soma o desvio total). Mês anterior e desvios relativos em número ficam na aba Curvas. */
function tabEap(c) {
  const pior = Math.min(...c.eap.filter((e) => e.nivel).map((e) => e.imp));
  return `<table class="rl-tab"><thead><tr><th rowspan="2">Descrição</th>
      <th colspan="2" class="c">Semana até ${fDataC(c.kpis.fimSem)}</th><th colspan="3" class="c">Acumulado até ${fDataC(c.kpis.fimSem)}</th><th rowspan="2" class="num imp-c">Impacto no<br>contrato</th></tr>
    <tr><th class="num">Previsto</th><th class="num">Realizado</th><th class="num">Previsto</th><th class="num">Realizado</th><th class="num">Desvio</th></tr></thead>
    <tbody>${c.eap.map(({ nome, nivel, m, imp }) => `<tr class="${nivel === 0 ? "total" : ""}"><td class="quebra" style="padding-left:${4 + nivel * 10}px">${esc(nome)}</td>
      <td class="num">${fP(m.semPrev)}</td><td class="num">${fP(m.semReal)}</td>
      <td class="num">${fP(m.acPrev)}</td><td class="num">${fP(m.acReal)}</td><td class="num ${m.acReal < m.acPrev - 5e-5 ? "neg" : ""}"><span class="cf">${farol(m.acDesv)}<span>${fPP(m.acReal - m.acPrev)}</span></span></td>
      <td class="num imp-c ${imp < 0 ? "neg" : ""}">${nivel && imp < 0 ? `<i style="width:${((imp / pior) * 11).toFixed(1)}mm"></i>` : ""}${fPP(imp / 1e4)}</td></tr>`).join("")}</tbody></table>
    <p class="rl-nota">Ícone: desvio relativo do acumulado (✓ no previsto · ! até 10% abaixo · ✕ mais de 10% abaixo). <b>Impacto no contrato:</b> desvio × peso da disciplina; a soma dá o desvio total.</p>`;
}

function tabMarcos(c) {
  const dd = isoParaDia(c.r.corte);
  const sit = (m) => {
    if (m.status === 2) return `<span class="rl-pill ok">Concluído</span>`;
    const d = m.fim != null && m.blFim != null ? m.fim - m.blFim : null;
    if (d > 0) return `<span class="rl-pill bad">+${d} d</span>`;
    if (m.blFim != null && m.blFim <= dd) return `<span class="rl-pill bad">LB vencida</span>`;
    return `<span class="rl-pill todo">No prazo</span>`;
  };
  const ms = c.marcos.filter((m) => !/^data de in[ií]cio/i.test(m.nome.trim()));   // o início do contrato já passou: não interessa no quadro
  return ms.length ? `<table class="rl-tab"><thead><tr><th>Marco</th><th class="num">Planejado</th><th class="num">Tendência / real</th><th>Situação</th></tr></thead><tbody>`
    + ms.map((m) => `<tr><td class="quebra">${esc(m.nome)}</td><td class="num">${fData(m.blFim)}</td><td class="num">${fData(m.fim)}</td><td>${sit(m)}</td></tr>`).join("") + "</tbody></table>"
    : `<p class="rl-vazio">Sem marcos.</p>`;
}

/** Programação da semana em Gantt de quadradinhos: um quadrado por dia programado, agrupado por disciplina.
    Toda disciplina aparece (com o total e os dias em que tem frente); as atividades entram até encher o bloco. */
function tabProg(c) {
  const p = c.prog; if (!p?.semana) return `<p class="rl-vazio">Nenhuma programação publicada para a semana.</p>`;
  const sem = p.semana, ant = c.ppcAnt;      // o PPC é o da semana que se encerrou; a programação é a da que se abre
  const itens = sem.itens.filter((x) => x.ini || x.fim);
  const dias = (sem.dias || []).filter((d) => d >= sem.inicio && d <= sem.fim);
  const grupos = [];
  for (const x of itens) {
    const nome = x.disc || "Sem disciplina";
    let g = grupos.find((g) => g.nome === nome); if (!g) grupos.push((g = { nome, itens: [], mostra: 0 }));
    g.itens.push(x);
  }
  // shortcut: limite fixo de linhas para caber no bloco; se o bloco mudar de altura, ajustar MAX_LINHAS
  const MAX_LINHAS = 30;
  let vagas = MAX_LINHAS - grupos.length;
  while (vagas > 0 && grupos.some((g) => g.mostra < g.itens.length))
    for (const g of grupos) if (vagas > 0 && g.mostra < g.itens.length) { g.mostra++; vagas--; }
  const sem3 = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  const cab = dias.map((d) => { const t = new Date(d + "T12:00:00Z"); return `<span class="pd"><b>${sem3[t.getUTCDay()]}</b>${String(t.getUTCDate()).padStart(2, "0")}</span>`; }).join("");
  const quad = (on, cls = "") => `<span class="pq${on ? " on" : ""} ${cls}"></span>`;
  const linhas = grupos.map((g) => {
    const temDia = (d) => g.itens.some((x) => x.dias?.[d] != null);
    const resto = g.itens.length - g.mostra;
    return `<div class="pg grupo"><span class="pn">${esc(g.nome)} <small>${g.itens.length} ${g.itens.length === 1 ? "atividade" : "atividades"}${resto ? ` · +${resto} não listada${resto > 1 ? "s" : ""}` : ""}</small></span>${dias.map((d) => quad(temDia(d), "g")).join("")}</div>`
      + g.itens.slice(0, g.mostra).map((x) => {
        return `<div class="pg"><span class="pn">${esc(x.nome)}${x.resp ? ` <small>${esc(x.resp)}</small>` : ""}</span>${dias.map((d) => quad(x.dias?.[d] != null)).join("")}</div>`;
      }).join("");
  }).join("");
  return `<div class="rl-ppc">${ant?.ppc != null ? `<b>PPC até ${fDataC(semanaObra(ant.inicio)[1])}: ${fP(ant.ppc)}</b><span>${ant.concluidas} de ${ant.programadas} concluídas</span>` : ""}<span>${itens.length} atividades programadas em ${grupos.length} disciplinas</span><span>${fBR(p.inicio)} a ${fBR(p.fim)}</span></div>
    <div class="rl-pgantt" style="--nd:${dias.length}"><div class="pg cab"><span class="pn"></span>${cab}</div>${linhas}</div>
    <div class="legenda rl-pleg"><span><i class="pq on"></i>dia programado</span><span><i class="pq on g"></i>disciplina com frente no dia</span></div>`;
}

/** Cores das etapas do plano de suprimentos (também no A3 do celular). */
export const CORES_ETAPA = ["#d5dbe6", "#b4c2da", "#8ea3c7", "#5f7fb3", "#1e3a6e", "#4d9e85", "#0e9a6b"];

/** Fornecimentos: itens do plano por etapa (barra empilhada), entregas atrasadas (chegada prevista vencida) e o
    que precisa chegar nos próximos 60 dias e ainda não tem contrato (vermelho = necessidade já vencida no corte). */
function tabSup(c) {
  const S = c.sup; if (!S) return `<p class="rl-vazio">Nenhum plano de suprimentos publicado.</p>`;
  const cores = CORES_ETAPA;
  const barra = S.porEtapa.map((n, i) => n ? `<i style="flex:${n};background:${cores[i]}" title="${S.etapas[i]}: ${n}"></i>` : "").join("");
  const leg = S.porEtapa.map((n, i) => `<li><i style="background:${cores[i]}"></i>${S.etapas[i]}<b>${nf(0).format(n)}</b></li>`).join("");
  // shortcut: limites fixos para caber no bloco; se a altura dele mudar, ajustar MAX e MAXA
  const MAX = 10, lista = S.atencao.slice(0, MAX), MAXA = 4, atr = S.atrasadas || [];
  const linha = (data, verm, g, extra) => `<tr><td class="num ${verm ? "neg" : ""}">${fBR(data).slice(0, 5)}</td><td><div class="el" title="${esc(g.desc)}">${esc(g.desc)}</div><div class="rl-nota">${extra}</div></td></tr>`;
  return `<div class="rl-sup"><div><div class="rl-sup-tot"><b>${nf(0).format(S.total)}</b> itens no plano · <b>${nf(0).format(S.porEtapa[6])}</b> entregues</div>
    <div class="rl-sup-barra">${barra}</div><ul class="rl-sup-leg">${leg}</ul>
    <h4 class="rl-sub">Entregas atrasadas${atr.length ? ` · <span class="neg">${atr.length}</span>` : ""}</h4>
    ${atr.length ? `<table class="rl-tab rl-sup-tab um"><tbody>${atr.slice(0, MAXA).map((g) => linha(g.cheg, true, g, `chegada prevista · ${S.etapas[g.etapa]}${g.n > 1 ? ` · ${g.n} itens` : ""}`)).join("")}</tbody></table>${atr.length > MAXA ? `<p class="rl-nota">+ ${atr.length - MAXA} na lista completa.</p>` : ""}`
      : `<p class="rl-vazio">Nenhuma entrega com chegada prevista vencida.</p>`}</div>
    <div><h4 class="rl-sub">Necessários até ${fDataC(isoParaDia(S.ate))} e ainda sem contrato${S.vencidos ? ` · <span class="neg">${S.vencidos} já ${S.vencidos > 1 ? "vencidos" : "vencido"}</span>` : ""}</h4>
    ${lista.length ? `<table class="rl-tab rl-sup-tab"><tbody>${lista.map((g) => linha(g.nec, g.nec <= S.corte, g, `${S.etapas[g.etapa]}${g.n > 1 ? ` · ${g.n} atividades` : ""}`)).join("")}</tbody></table>`
      : `<p class="rl-vazio">Nada pendente nos próximos 60 dias.</p>`}
    ${S.atencao.length > MAX ? `<p class="rl-nota">+ ${S.atencao.length - MAX} itens na lista completa.</p>` : ""}
    ${S.porFrente?.length ? `<h4 class="rl-sub">Itens sem contrato por frente</h4>${S.porFrente.slice(0, 6).map((f, _, a) => `<div class="sens"><span class="el" title="${esc(f.frente)}">${esc(f.frente)}</span><i style="width:${(f.n / a[0].n) * 100}%"></i><b>${nf(0).format(f.n)}</b></div>`).join("")}` : ""}</div></div>`;
}

/** Visão 4 meses em Gantt: atividades importantes em barras com o nome à esquerda (cores do Primavera), marcos
    do período embaixo (losangos com linha tracejada), escala com o último dia de cada mês e a linha do corte. */
function ganttJanela(c) {
  const J = c.janela; if (!J || !J.ativ.length) return `<p class="rl-vazio">Nada no período.</p>`;
  const N = J.fim + 1 - J.ini, x = (d) => Math.max(0, Math.min(100, ((d - J.ini) / N) * 100));
  const fimMeses = [];
  for (let d = J.ini; d <= J.fim; d++) if (new Date((d + 1) * 864e5).getUTCDate() === 1) fimMeses.push(d);
  // rótulos dos marcos (embaixo) em até 4 alturas, sem se sobrepor (~1,35 mm por letra numa trilha de ~190 mm)
  const ocupado = [[], [], [], []];
  const marcos = J.marcos.map((m) => {
    const txt = `${m.nome} · ${fDataC(m.fim)}`, px = x(m.fim), w = (txt.length * 1.35 / 190) * 100 + 1, esq = px + w > 100;
    const de = esq ? px - w : px - 0.5, ate = esq ? px + 0.5 : px + w;
    const nv = ocupado.findIndex((l) => l.every(([a, b]) => ate < a || de > b));
    if (nv < 0) return "";                                       // sem espaço: fica só a linha tracejada no corpo
    ocupado[nv].push([de, ate]);
    return `<div class="gm" style="left:${px}%;--nv:${nv}"><i></i><span class="${esq ? "esq" : ""}">${esc(txt)}</span></div>`;
  }).join("");
  // cores do Primavera: azul = realizado até o corte; verde = restante; vermelho = restante crítico.
  // O nome fica sempre à esquerda do início da barra (pode avançar sobre a margem esquerda da folha).
  const xc = x(J.corte + 1);
  const barras = J.ativ.map((a) => {
    const x0 = x(a.ini), x1 = x(a.fim + 1), xr = a.status !== 0 ? Math.min(Math.max(xc, x0), x1) : x0;
    return `<div class="gl"><span class="gn"></span><span class="gt">
      ${xr > x0 ? `<b class="real" style="left:${x0}%;width:${xr - x0}%"></b>` : ""}${x1 > xr ? `<b class="${a.critica ? "crit" : "rest"}" style="left:${xr}%;width:${Math.max(0.6, x1 - xr)}%"></b>` : ""}
      <span class="gr${a.critica ? " crit" : ""}" style="right:${100 - x0 + 0.4}%" title="${fDataC(a.ini)} a ${fData(a.fim)}">${esc(a.nome)}</span></span></div>`;
  }).join("");
  return `<div class="rl-gantt">
    <div class="gl gesc"><span class="gn"></span><span class="gt">${fimMeses.map((d) => `<em style="left:${x(d + 1)}%">${fDataC(d)}</em>`).join("")}</span></div>
    <div class="gcorpo">${barras}
      <div class="gl gfundo"><span class="gn"></span><span class="gt">${fimMeses.map((d) => `<u style="left:${x(d + 1)}%"></u>`).join("")}
        ${J.marcos.map((m) => `<u class="m" style="left:${x(m.fim)}%"></u>`).join("")}<u class="corte" style="left:${xc}%"></u></span></div></div>
    <div class="gl gmarcos"><span class="gn"></span><span class="gt">${marcos}</span></div>
    <p class="rl-nota"><b class="leg real"></b> realizado até o corte · <b class="leg rest"></b> restante · <b class="leg crit"></b> restante crítico · ◆ marco · linha azul: corte ${fDataC(J.corte)}</p>
  </div>`;
}

function tabImpacto(c) {
  if (!c.impacto.length) return `<p class="rl-vazio">Nenhuma atividade atrás do previsto.</p>`;
  return `<table class="rl-tab"><thead><tr><th>Atividade</th><th class="num">Previsto</th><th class="num">Real</th><th class="num">Impacto</th></tr></thead><tbody>`
    + c.impacto.map((x) => `<tr><td class="quebra">${esc(x.nome)}<div class="rl-nota">${esc(x.grupo)} · ${st[x.status]}</div></td><td class="num">${fP(x.acPrev, 0)}</td><td class="num">${fP(x.acReal, 0)}</td><td class="num neg">${fP(x.desvio, 2)}</td></tr>`).join("") + "</tbody></table>";
}

/** Monta as duas folhas em #rlFolhas e desenha os gráficos. c: contexto montado em app.js. */
export function montarRelatorio(c) {
  $("#rlFolhas").innerHTML = `
  <article class="folha" id="rlF1">
    ${cabecalho(c, 1)}
    <div class="rl-grade g1">
      ${bloco("Curva de avanço", `<div class="legenda" id="rlLegCurva"></div><div class="rl-graf" id="rlCurva"></div>`, "a-curva", "acumulado mensal · LB × real × tendência")}
      ${bloco("Principais marcos de contrato", tabMarcos(c), "a-marcos")}
      ${bloco("Avanço físico", kpisFisico(c.kpis), "a-quadro")}
      ${bloco("Avanço por semana", `<div class="legenda" id="rlLegSem"></div><div class="rl-graf" id="rlSem"></div>`, "a-sem", "LB × real")}
      <div class="rl-baixo2">
      ${bloco("Registro fotográfico", `<div class="rl-fotos">${[0, 1, 2].map((i) => { const f = c.fotos?.[i]; return `<figure><div>${f?.img ? `<img src="${f.img}" alt="">` : ""}</div><figcaption>${esc(f?.legenda || (f?.img ? "" : "foto da semana"))}</figcaption></figure>`; }).join("")}</div>`, "a-fotos")}
      ${bloco("Fornecimentos", tabSup(c), "a-sup", c.sup?.atualizado ? `plano atualizado em ${fBR(c.sup.atualizado)}` : "")}
      </div>
      <div class="rl-baixo">
      ${bloco("Avanço por EAP", tabEap(c), "a-eap")}
      ${bloco("Avanço financeiro", c.fin ? `<div class="rl-kpis tres" id="rlFinKpis"></div><div class="legenda" id="rlFinLeg"></div><div class="rl-graf" id="rlFin"></div>` : `<p class="rl-vazio">Nenhum boletim de medição publicado.</p>`, "b-fin", c.fin ? `previsto (LB) × medido, acumulado em R$ · BM até ${fMesC(c.fin.comp)}` : "")}
      </div>
    </div>
  </article>
  <article class="folha" id="rlF2">
    ${cabecalho(c, 2)}
    <div class="rl-grade g2">
      ${bloco("Histogramas de mão de obra", c.ef ? `<div class="rl-hist"><div><h4>MOI</h4><div class="legenda" id="rlMoiLeg"></div><div class="rl-graf" id="rlMoi"></div></div><div><h4>MOD</h4><div class="legenda" id="rlModLeg"></div><div class="rl-graf" id="rlMod"></div></div></div>` : `<p class="rl-vazio">Nenhuma apropriação publicada.</p>`, "b-hist", c.ef ? `contratados no fim do mês × proposta · contrato inteiro` : "")}
      ${bloco(`Programação de serviços${c.prog ? " · semana até " + fBR(c.prog.fim).slice(0, 5) : ""}`, tabProg(c), "b-prog")}
      ${bloco("Visão 4 meses · atividades importantes", ganttJanela(c), "b-jan", c.janela ? `${fDataC(c.janela.ini)} a ${fData(c.janela.fim)}` : "")}
      ${bloco("Atividades que mais pesam no desvio", tabImpacto(c), "b-imp")}
    </div>
  </article>`;
  ajustarEscala();
  // gráficos (cores da folha: sempre as do tema claro)
  const cores = COR($("#rlF1"));
  // semanas em volta do corte: colunas LB × real (como no relatório OPR), valor escrito em cima de cada coluna
  const sS = [{ nome: "LB", cor: cores.prev, vals: c.semanas.map((w) => w.lb) }, { nome: "Real", cor: cores.real, vals: c.semanas.map((w) => w.real) }];
  legenda($("#rlLegSem"), sS);
  colunas($("#rlSem"), { cats: c.semanas.map((w) => ({ rot: fDataC(w.fim), dica: `Semana até ${fData(w.fim)}` })), series: sS,
    fmtY: (v) => fP(v, 2), rotulos: true, marcaCat: c.semanas.findIndex((w) => w.fim === c.kpis.fimSem) });
  if (c.mensal) legenda($("#rlLegCurva"), desenharMensal($("#rlCurva"), c.mensal, cores));
  else $("#rlCurva").innerHTML = `<p class="rl-vazio">A curva mensal precisa de uma publicação nova do cronograma com o fQuantidades_Previsto.</p>`;
  if (c.fin) desenharFinanceiro({ retrato: c.r, bm: c.fin.bm, comp: c.fin.comp, alvo: { resumo: true, raiz: $("#rlF2"), kpis: $("#rlFinKpis"), legCurva: $("#rlFinLeg"), curva: $("#rlFin") } });
  if (c.ef) histogramasEfetivo(c.ef.M, c.ef.ap, c.ef.hist, c.ef.ms, c.ef.mes, [$("#rlMoi"), $("#rlMod")], COR($("#rlF2")), [$("#rlMoiLeg"), $("#rlModLeg")]);
}

/** Na tela, a folha (420 mm) é reduzida para caber na largura; no PDF vai no tamanho real. */
export function ajustarEscala() {
  const v = $("#rlVista"), f = $("#rlFolhas"); if (!v || !f.firstElementChild) return;
  const W = f.firstElementChild.offsetWidth, k = Math.min(1, (v.clientWidth - 2) / W);
  f.style.transform = `scale(${k})`; v.style.height = f.offsetHeight * k + "px";
}

/** Baixa as duas folhas num PDF A3 (no celular elas ficam escondidas, mas montadas). */
export const baixarA3 = (semana) => { const f = document.querySelectorAll("#rlFolhas .folha"); if (f.length) return baixarFolhas(f, `Relatorio_A3_S${String(semana).padStart(2, "0")}`); };
