/* Relatório A3 no celular: a folha não cabe na tela, então a aba mostra o principal em cartões (os mesmos dados, de
   reunirA3 em app.js) e o botão baixa o A3 completo em PDF. */
import { desenharMensal } from "./curvas.js";
import { legenda } from "./graficos.js";
import { isoParaDia } from "./p6.js";
import { $, COR, cardDuplo, esc, fBR, fP, fPP, fData, fDataC, nf } from "./util.js";
import { baixarA3 } from "./relatorio.js";

export const noCelular = () => matchMedia("(max-width:700px)").matches;
const tom = (v) => (v < -5e-5 ? "neg" : "pos");
const farol = (v) => (v == null ? ["neutro", "–", "sem previsto"] : v >= -0.005 ? ["bom", "✓", "no previsto"] : v >= -0.10 ? ["atencao", "!", "até 10% abaixo"] : ["critico", "✕", "mais de 10% abaixo"]);
const cartao = (titulo, corpo, sub = "") => `<section class="card"><h2>${titulo}</h2>${sub ? `<p class="muted">${sub}</p>` : ""}${corpo}</section>`;
const linha = (nome, det, val, cls = "") => `<li><span><b>${nome}</b><small>${det}</small></span><strong class="${cls}">${val}</strong></li>`;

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
    ${cartao("Avanço por EAP", `<ul class="rc-l">${c.eap.map(({ nome, nivel, m, imp }) => { const [f, s, t] = farol(m.acDesv), d = m.acReal - m.acPrev;
      return linha(esc(nome), `${fP(m.acReal)} de ${fP(m.acPrev)} previstos${nivel ? `<br>Impacto no contrato: <b class="imp ${imp < 0 ? "neg" : ""}">${fPP(imp / 1e4)}</b>` : ""}`, `<span class="farol ${f}" title="${t}">${s}</span> ${fPP(d)}`, tom(d)); }).join("")}</ul>`, "acumulado e desvio")}
    ${marcos.length ? cartao("Marcos do contrato", `<ul class="rc-l">${marcos.join("")}</ul>`) : ""}
    ${cartao("Maiores desvios", c.impacto.length ? `<ul class="rc-l">${c.impacto.slice(0, 7).map((x) => linha(esc(x.nome), `${esc(x.grupo)} · ${fP(x.acReal, 0)} de ${fP(x.acPrev, 0)}`, fP(x.desvio, 2), "neg")).join("")}</ul>`
      : `<p class="muted">Nenhuma atividade atrás do previsto.</p>`, "impacto no avanço do contrato")}
    ${fotos.length ? cartao("Fotos da semana", fotos.map((f) => `<figure class="rc-foto"><img src="${f.img}" alt="${esc(f.legenda || "Foto da semana")}"><figcaption class="muted">${esc(f.legenda || "")}</figcaption></figure>`).join("")) : ""}`;
  if (c.mensal && noCelular()) legenda($("#rcLeg"), desenharMensal($("#rcCurva"), c.mensal, COR()));
  $("#rcPdf").onclick = () => baixarA3(c.r.semana);
}
