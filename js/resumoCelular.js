/* Relatório A3 no celular: a folha não cabe na tela, então a aba mostra o principal em cartões (os mesmos dados, de
   reunirA3 em app.js) e o botão baixa o A3 completo em PDF. O PDF é feito aqui, com a imagem das folhas, porque a
   impressão do celular nem sempre respeita o tamanho A3. */
import { desenharMensal } from "./curvas.js";
import { legenda } from "./graficos.js";
import { isoParaDia } from "./p6.js";
import { $, COR, cardDuplo, esc, fBR, fP, fPP, fData, fDataC, nf } from "./util.js";
import { fotografar } from "../../controles/js/relatorio.js";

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
      <button class="btn" id="rcPdf">Baixar A3 completo (PDF)</button><p class="muted" id="rcMsg" role="status"></p></section>
    <div class="grid kpis duplos">
      ${cardDuplo(`Semana até ${fDataC(k.fimSem)}`, ["Previsto", fP(k.semPrev)], ["Realizado", fP(k.semReal)], dv(k.semReal - k.semPrev), tom(k.semReal - k.semPrev))}
      ${cardDuplo("Acumulado", ["Previsto", fP(k.acPrev)], ["Realizado", fP(k.acReal)], `${dv(k.acReal - k.acPrev)} · SPI ${k.spi == null ? "—" : nf(2).format(k.spi)}`, tom(k.acReal - k.acPrev))}
    </div>
    ${c.mensal ? cartao("Curva de avanço", `<div class="legenda" id="rcLeg"></div><div class="graf" id="rcCurva" role="img" aria-label="Curva de avanço acumulado por mês"></div>`) : ""}
    ${cartao("Avanço por EAP", `<ul class="rc-l">${c.eap.map(({ nome, m }) => { const [f, s, t] = farol(m.acDesv), d = m.acReal - m.acPrev;
      return linha(esc(nome), `${fP(m.acReal)} de ${fP(m.acPrev)} previstos`, `<span class="farol ${f}" title="${t}">${s}</span> ${fPP(d)}`, tom(d)); }).join("")}</ul>`, "acumulado e desvio")}
    ${marcos.length ? cartao("Marcos do contrato", `<ul class="rc-l">${marcos.join("")}</ul>`) : ""}
    ${cartao("Maiores desvios", c.impacto.length ? `<ul class="rc-l">${c.impacto.slice(0, 7).map((x) => linha(esc(x.nome), `${esc(x.grupo)} · ${fP(x.acReal, 0)} de ${fP(x.acPrev, 0)}`, fP(x.desvio, 2), "neg")).join("")}</ul>`
      : `<p class="muted">Nenhuma atividade atrás do previsto.</p>`, "impacto no avanço do contrato")}
    ${fotos.length ? cartao("Fotos da semana", fotos.map((f) => `<figure class="rc-foto"><img src="${f.img}" alt="${esc(f.legenda || "Foto da semana")}"><figcaption class="muted">${esc(f.legenda || "")}</figcaption></figure>`).join("")) : ""}`;
  if (c.mensal && noCelular()) legenda($("#rcLeg"), desenharMensal($("#rcCurva"), c.mensal, COR()));
  $("#rcPdf").onclick = () => baixarA3(c.r.semana);
}

/** Baixa as duas folhas do A3 num PDF. */
export async function baixarA3(semana) {
  const b = $("#rcPdf"), msg = $("#rcMsg"); if (!b || b.disabled) return;
  b.disabled = true; msg.className = "muted"; msg.textContent = "Montando o A3… leva alguns segundos.";
  try {
    const pags = [];
    for (const f of document.querySelectorAll("#rlFolhas .folha")) {
      const c = f.cloneNode(true);
      const t = await fotografar(c, { backgroundColor: "#ffffff", windowWidth: 1700, windowHeight: 1200 });
      const img = await new Promise((ok, erro) => t.toBlob((x) => (x ? ok(x) : erro(new Error("imagem vazia"))), "image/jpeg", 0.9));
      pags.push({ w: t.width, h: t.height, img: new Uint8Array(await img.arrayBuffer()) });
      t.width = t.height = 0;                                    // devolve a memória: o celular tem pouca
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([pdfDeImagens(pags)], { type: "application/pdf" }));
    a.download = `Relatorio_A3_S${String(semana).padStart(2, "0")}.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    msg.textContent = "Pronto: o PDF foi para os downloads.";
  } catch (e) { console.error(e); msg.className = "erro"; msg.textContent = "Não foi possível gerar o A3: " + (e.message || e) + "."; }
  b.disabled = false;
}

/** PDF mínimo: uma imagem JPEG por página A3 deitada. pags: [{w, h, img: Uint8Array}] → Uint8Array */
export function pdfDeImagens(pags) {
  const enc = new TextEncoder(), partes = [], pos = [], W = 1190.55, H = 841.89; let n = 0;
  const poe = (x) => { const u = typeof x === "string" ? enc.encode(x) : x; partes.push(u); n += u.length; };
  const obj = (id, ...x) => { pos[id] = n; poe(`${id} 0 obj\n`); x.forEach(poe); poe("\nendobj\n"); };
  poe("%PDF-1.4\n");
  obj(1, "<</Type/Catalog/Pages 2 0 R>>");
  obj(2, `<</Type/Pages/Count ${pags.length}/Kids[${pags.map((_, i) => `${3 + 3 * i} 0 R`).join(" ")}]>>`);
  pags.forEach((p, i) => {
    const id = 3 + 3 * i, des = `q ${W} 0 0 ${H} 0 0 cm /I Do Q`;
    obj(id, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</XObject<</I ${id + 2} 0 R>>>>/Contents ${id + 1} 0 R>>`);
    obj(id + 1, `<</Length ${des.length}>>stream\n${des}\nendstream`);
    obj(id + 2, `<</Type/XObject/Subtype/Image/Width ${p.w}/Height ${p.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${p.img.length}>>stream\n`, p.img, "\nendstream");
  });
  const ini = n;
  poe(`xref\n0 ${pos.length}\n0000000000 65535 f \n${pos.slice(1).map((p) => String(p).padStart(10, "0") + " 00000 n \n").join("")}trailer<</Size ${pos.length}/Root 1 0 R>>\nstartxref\n${ini}\n%%EOF`);
  const out = new Uint8Array(n); let k = 0; for (const p of partes) { out.set(p, k); k += p.length; }
  return out;
}
