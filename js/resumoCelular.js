/* Relatório A3 no celular: a folha não cabe na tela, então a aba mostra os mesmos blocos em cartões, na ordem dela (os dados
   são os de reunirA3 em app.js) e o botão baixa o A3 completo em PDF. */
import { desenharMensal, semanasHtml } from "./curvas.js";
import { legenda } from "./graficos.js";
import { isoParaDia, semanaObra } from "./p6.js";
import { $, COR, cardDuplo, esc, fBR, fP, fPP, fData, fDataC, fMesC, nf } from "./util.js";
import { baixarA3, CORES_ETAPA } from "./relatorio.js";
import { desenharFinanceiro, histogramasEfetivo } from "./visoes2.js";

export const noCelular = () => matchMedia("(max-width:700px)").matches;
const tom = (v) => (v < -5e-5 ? "neg" : "pos");
const farol = (v) => (v == null ? ["neutro", "–", "sem previsto"] : v >= -0.005 ? ["bom", "✓", "no previsto"] : v >= -0.10 ? ["atencao", "!", "até 10% abaixo"] : ["critico", "✕", "mais de 10% abaixo"]);
const cartao = (titulo, corpo, sub = "") => `<section class="card"><h2>${titulo}</h2>${sub ? `<p class="muted">${sub}</p>` : ""}${corpo}</section>`;
const abertos = new Set();      // blocos que a pessoa abriu: continuam abertos ao trocar de semana
/** Cartão fechado: só o título e o resumo à vista; o toque abre. */
const cartaoFechado = (titulo, corpo, sub) => `<details class="card rc-bloco" data-b="${titulo}"><summary><h2>${titulo}</h2><p class="muted">${sub}</p></summary>${corpo}</details>`;
const linha = (nome, det, val, cls = "") => `<li><span><b>${nome}</b><small>${det}</small></span><strong class="${cls}">${val}</strong></li>`;

const vazio = (t) => `<p class="muted">${t}</p>`;
/** Lista com os n primeiros à vista e o resto em "Ver mais". */
const lista = (itens, n) => `<ul class="rc-l">${itens.slice(0, n).join("")}</ul>${itens.length > n ? `<details class="rc-mais"><summary>Ver mais ${itens.length - n}</summary><ul class="rc-l">${itens.slice(n).join("")}</ul></details>` : ""}`;

/** Programação da semana que se abre, por disciplina (toque para abrir), com os dias de cada atividade, e o PPC da que se encerrou. */
function programacao(c) {
  const p = c.prog, sem = p?.semana, ant = c.ppcAnt;
  const ppc = ant?.ppc != null ? `<b>PPC até ${fDataC(semanaObra(ant.inicio)[1])}: ${fP(ant.ppc)}</b> · ${ant.concluidas} de ${ant.programadas} concluídas` : "";
  if (!sem) return cartao("Programação de serviços", (ppc && `<p>${ppc}</p>`) + vazio("Nenhuma programação publicada para a semana."));
  const itens = sem.itens.filter((x) => x.ini || x.fim), dias = (sem.dias || []).filter((d) => d >= sem.inicio && d <= sem.fim);
  const grupos = new Map();
  for (const x of itens) { const k = x.disc || "Sem disciplina"; grupos.set(k, [...(grupos.get(k) || []), x]); }
  const letra = (d) => "DSTQQSS"[new Date(d + "T12:00:00Z").getUTCDay()];
  const quais = (x) => dias.filter((d) => x.dias?.[d] != null);
  return cartaoFechado("Programação de serviços", [...grupos].map(([nome, l]) => `<details class="rc-mais"><summary><b>${esc(nome)}</b> <small>${l.length} ${l.length === 1 ? "atividade" : "atividades"}</small></summary>
    <ul class="rc-l">${l.map((x) => `<li><span><b>${esc(x.nome)}</b>${x.resp ? `<small>${esc(x.resp)}</small>` : ""}</span><span class="rc-dias" role="img" aria-label="Dias programados: ${quais(x).map((d) => fBR(d).slice(0, 5)).join(", ") || "nenhum"}">${dias.map((d) => `<i class="${x.dias?.[d] != null ? "on" : ""}">${letra(d)}</i>`).join("")}</span></li>`).join("")}</ul></details>`).join(""),
    `${ppc ? ppc + "<br>" : ""}${fBR(p.inicio)} a ${fBR(p.fim)} · ${itens.length} atividades`);
}

function fornecimentos(c) {
  const S = c.sup; if (!S) return cartao("Fornecimentos", vazio("Nenhum plano de suprimentos publicado."));
  const n0 = nf(0).format, atr = S.atrasadas || [], sub = (t, n = 0) => `<h3 class="rc-sub">${t}${n ? ` · <span class="neg">${n}</span>` : ""}</h3>`;
  const item = (data, verm, g, extra) => linha(esc(g.desc), extra, fBR(data).slice(0, 5), verm ? "neg" : "");
  return cartaoFechado("Fornecimentos", `<div class="rc-barra">${S.porEtapa.map((n, i) => (n ? `<i style="flex:${n};background:${CORES_ETAPA[i]}"></i>` : "")).join("")}</div>
    <ul class="rc-leg">${S.porEtapa.map((n, i) => `<li><i style="background:${CORES_ETAPA[i]}"></i>${S.etapas[i]}<b>${n0(n)}</b></li>`).join("")}</ul>
    ${sub("Entregas atrasadas", atr.length)}${atr.length ? lista(atr.map((g) => item(g.cheg, true, g, `chegada prevista · ${S.etapas[g.etapa]}${g.n > 1 ? ` · ${g.n} itens` : ""}`)), 4) : vazio("Nenhuma entrega com chegada prevista vencida.")}
    ${sub(`Necessários até ${fDataC(isoParaDia(S.ate))} e sem contrato`, S.atencao.length)}${S.atencao.length ? lista(S.atencao.map((g) => item(g.nec, g.nec <= S.corte, g, `${S.etapas[g.etapa]}${g.n > 1 ? ` · ${g.n} atividades` : ""}`)), 5) : vazio("Nada pendente nos próximos 60 dias.")}
    ${S.porFrente?.length ? sub("Itens sem contrato por frente") + `<ul class="rc-l">${S.porFrente.slice(0, 6).map((f) => linha(esc(f.frente), "", n0(f.n))).join("")}</ul>` : ""}`,
    `<b>${n0(S.total)}</b> itens no plano · <b>${n0(S.porEtapa[6])}</b> entregues${atr.length ? ` · <b class="neg">${atr.length} ${atr.length > 1 ? "atrasadas" : "atrasada"}</b>` : ""}${S.atualizado ? `<br>plano atualizado em ${fBR(S.atualizado)}` : ""}`);
}

/** Visão de 4 meses: cada atividade com as datas e a barra no período (azul = realizado, verde = restante, vermelho = crítico). */
function janela(c) {
  const J = c.janela; if (!J?.ativ.length) return cartao("Visão 4 meses", vazio("Nada no período."));
  const x = (d) => Math.max(0, Math.min(100, ((d - J.ini) / (J.fim + 1 - J.ini)) * 100)), xc = x(J.corte + 1);
  const itens = J.ativ.map((a) => {
    const x0 = x(a.ini), x1 = x(a.fim + 1), xr = a.status !== 0 ? Math.min(Math.max(xc, x0), x1) : x0;
    return `<li class="rc-gantt"><span><b>${esc(a.nome)}</b><small>${fData(a.ini)} a ${fData(a.fim)}${a.critica ? ` · <span class="neg">crítica</span>` : ""}</small></span>
      <div aria-hidden="true"><i class="real" style="left:${x0}%;width:${xr - x0}%"></i><i class="${a.critica ? "crit" : "rest"}" style="left:${xr}%;width:${x1 - xr}%"></i><u style="left:${xc}%"></u></div></li>`;
  });
  return cartaoFechado("Visão 4 meses", lista(itens, 6) + `<p class="rc-nota"><i class="real"></i> realizado <i class="rest"></i> restante <i class="crit"></i> restante crítico · linha: corte ${fDataC(J.corte)}</p>`
    + (J.marcos.length ? `<h3 class="rc-sub">Marcos do período</h3><ul class="rc-l">${[...J.marcos].sort((a, b) => a.fim - b.fim).map((m) => linha(esc(m.nome), "", fDataC(m.fim))).join("")}</ul>` : ""), `atividades importantes · ${fDataC(J.ini)} a ${fData(J.fim)}`);
}

/** Contratados × proposta no mês do relatório: "MOI 58 de 55 · MOD 280 de 178 (dez/26)". */
function maoDeObra({ M, mes }) {
  const r = M.real(mes), p = M.prev(mes), n = (v) => (v == null ? "—" : nf(0).format(v));
  return ["MOI", "MOD"].map((t) => `${t} <b>${n(r?.[t])}</b> de ${n(p?.[t])}`).join(" · ") + ` previstos em ${fMesC(mes)}`;
}

/** Monta os cartões em #rlCel. c: dados de reunirA3(). */
export function montarResumo(c) {
  const k = c.kpis, dd = isoParaDia(c.r.corte), dv = (v) => `<b class="${tom(v)}">desvio ${fPP(v)}</b>`;
  const marcos = c.marcos.filter((m) => !/^data de in[ií]cio/i.test(m.nome.trim())).map((m) => {
    const d = m.fim != null && m.blFim != null ? m.fim - m.blFim : 0;
    const [val, cls] = m.status === 2 ? ["concluído", "pos"] : d > 0 ? [`+${d} dias`, "neg"] : m.blFim != null && m.blFim <= dd ? ["vencido", "neg"] : ["no prazo", "pos"];
    return linha(esc(m.nome), `planejado ${fData(m.blFim)} · ${m.status === 2 ? "real" : "tendência"} ${fData(m.fim)}`, val, cls);
  });
  const fotos = (c.fotos || []).filter((f) => f?.img);
  $("#rlCel").innerHTML = `
    <section class="card rc-topo"><h2>Relatório semanal</h2><p class="muted">${esc(c.periodo)} · avanço até ${fBR(c.r.corte)}</p>
      <button class="btn" id="rcPdf">Baixar A3 completo (PDF)</button></section>
    <div class="grid kpis duplos">
      ${cardDuplo(`Semana até ${fDataC(k.fimSem)}`, ["Previsto", fP(k.semPrev)], ["Realizado", fP(k.semReal)], dv(k.semReal - k.semPrev), tom(k.semReal - k.semPrev))}
      ${cardDuplo("Acumulado", ["Previsto", fP(k.acPrev)], ["Realizado", fP(k.acReal)], `${dv(k.acReal - k.acPrev)} · SPI ${k.spi == null ? "—" : nf(2).format(k.spi)}`, tom(k.acReal - k.acPrev))}
    </div>
    ${c.mensal ? cartao("Curva de avanço", `<div class="legenda" id="rcLeg"></div><div class="graf" id="rcCurva" role="img" aria-label="Curva de avanço acumulado por mês"></div>`) : ""}
    ${cartao("Avanço por semana", semanasHtml(c.semanas))}
    ${marcos.length ? cartao("Marcos do contrato", `<ul class="rc-l">${marcos.join("")}</ul>`) : ""}
    ${cartao("Avanço por EAP", `<ul class="rc-l">${c.eap.map(({ nome, nivel, m, imp }) => { const [f, s, t] = farol(m.acDesv), d = m.acReal - m.acPrev;
      return linha(esc(nome), `${fP(m.acReal)} de ${fP(m.acPrev)} previstos<br>Na semana: ${fP(m.semReal)} de ${fP(m.semPrev)}${nivel ? `<br>Impacto no contrato: <b class="imp ${imp < 0 ? "neg" : ""}">${fPP(imp / 1e4)}</b>` : ""}`, `<span class="farol ${f}" title="${t}">${s}</span> ${fPP(d)}`, tom(d)); }).join("")}</ul>`, "acumulado e desvio")}
    ${cartao("Avanço financeiro", c.fin ? `<div class="grid kpis rc-fin" id="rcFinKpis"></div><div class="legenda" id="rcFinLeg"></div><div class="graf" id="rcFin" role="img" aria-label="Previsto e medido acumulados por mês"></div>` : vazio("Nenhum boletim de medição publicado."), c.fin ? `previsto (LB) × medido · BM até ${fMesC(c.fin.comp)}` : "")}
    ${fotos.length ? cartao("Fotos da semana", fotos.map((f) => `<figure class="rc-foto"><img src="${f.img}" alt="${esc(f.legenda || "Foto da semana")}"><figcaption class="muted">${esc(f.legenda || "")}</figcaption></figure>`).join("")) : ""}
    ${fornecimentos(c)}
    ${!c.ef ? cartao("Histogramas de mão de obra", vazio("Nenhuma apropriação publicada.")) : cartaoFechado("Histogramas de mão de obra", ["Moi", "Mod"].map((t) => `<h3 class="rc-sub">${t.toUpperCase()}</h3><div class="legenda" id="rc${t}Leg"></div><div class="graf rc-hist" id="rc${t}" role="img" aria-label="Histograma ${t.toUpperCase()} por mês"></div>`).join(""), maoDeObra(c.ef))}
    ${programacao(c)}
    ${janela(c)}
    ${cartao("Maiores desvios", c.impacto.length ? lista(c.impacto.map((x) => linha(esc(x.nome), `${esc(x.grupo)} · ${fP(x.acReal, 0)} de ${fP(x.acPrev, 0)}`, fP(x.desvio, 2), "neg")), 7)
      : `<p class="muted">Nenhuma atividade atrás do previsto.</p>`, "impacto no avanço do contrato")}`;
  if (noCelular()) {
    if (c.mensal) legenda($("#rcLeg"), desenharMensal($("#rcCurva"), c.mensal, COR()));
    if (c.fin) desenharFinanceiro({ retrato: c.r, bm: c.fin.bm, comp: c.fin.comp, alvo: { resumo: true, raiz: $("#rlCel"), kpis: $("#rcFinKpis"), legCurva: $("#rcFinLeg"), curva: $("#rcFin") } });
    // os histogramas precisam da largura do cartão, que fechado não tem: são desenhados ao abrir
    const hist = $("#rcMoi")?.closest("details");
    if (hist) hist.ontoggle = () => hist.open && histogramasEfetivo(c.ef.M, c.ef.ap, c.ef.hist, c.ef.ms, c.ef.mes, [$("#rcMoi"), $("#rcMod")], COR(), [$("#rcMoiLeg"), $("#rcModLeg")]);
  }
  for (const d of document.querySelectorAll("#rlCel .rc-bloco")) {
    d.open = abertos.has(d.dataset.b);
    d.addEventListener("toggle", () => (d.open ? abertos.add(d.dataset.b) : abertos.delete(d.dataset.b)));
  }
  $("#rcPdf").onclick = () => baixarA3(c.r.semana);
}
