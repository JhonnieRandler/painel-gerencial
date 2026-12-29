/* Apresentação em PowerPoint no visual da reunião de progresso do consórcio: capa, slides extras (mão de obra, prazos,
   avanços e desvios, programação semanal, PPC) e, para cada modelo de curva (js/modelos.js), um slide com a curva mensal e as 4 últimas
   semanas e outro com os principais desvios.
   Gráficos e tabelas são do próprio PowerPoint (dá para editar). PptxGenJS: cópia em js/, baixada só ao gerar.
   Medidas em polegadas (13,33 × 7,5), tiradas da apresentação de vocês. */
import { fP, fData, fDataC, fMesC, aparar } from "./util.js";
import { diaParaISO, domingo, isoParaDia, limitesSemana, semanaObra } from "./p6.js";
import { apurarPPC, daSemana, linhasEntregas } from "./programacao.js";
import { script } from "../../controles/js/sessao.js";

const COR = { marca: "00144D", lb: "0B2545", real: "00B06B", tend: "ED7D31", neg: "FF0000", pos: "00A651", cinza: "6B7280", texto: "404040", l1: "CFD5EA", l2: "E9EBF5", grade: "E3E3E3" };
const FONTE = "Open Sans";
const corDesvio = (v) => (v < -5e-5 ? COR.neg : COR.pos);
const txt = (o) => ({ fontFace: FONTE, color: COR.marca, margin: 0, isTextBox: true, ...o });

function layouts(pptx, rodape) {
  pptx.defineSlideMaster({ title: "Capa", background: { path: "img/ppt-capa.jpg" } });
  pptx.defineSlideMaster({
    title: "Conteudo", background: { path: "img/ppt-fundo.jpg" },
    objects: [
      { placeholder: { options: { name: "titulo", type: "title", x: 0.55, y: 0.5, w: 12.2, h: 0.75, fontFace: FONTE, fontSize: 32, bold: true, color: COR.marca, align: "left", valign: "middle", margin: 0, fit: "shrink" }, text: "" } },
      { text: { text: rodape, options: txt({ x: 0.95, y: 6.95, w: 7.5, h: 0.41, fontSize: 9, color: COR.cinza, valign: "middle" }) } },
    ],
    slideNumber: { x: 0.55, y: 6.95, w: 0.4, h: 0.41, fontFace: FONTE, fontSize: 9, color: COR.cinza, align: "left", valign: "middle", margin: 0 },
  });
}

function capa(pptx, c) {
  const s = pptx.addSlide({ masterName: "Capa" });
  // título padrão: o desenho da reunião, em dois tamanhos; outro título diminui conforme o comprimento, para caber
  s.addText(c.titulo === TITULO ? [{ text: "REUNIÃO DE", options: { fontSize: 24, breakLine: true } }, { text: "PROGRESSO", options: { fontSize: 44 } }]
    : [{ text: c.titulo, options: { fontSize: c.titulo.length <= 12 ? 44 : c.titulo.length <= 34 ? 32 : 24 } }], txt({ x: 0.52, y: 1.85, w: 5.7, h: 1.25, bold: true, valign: c.titulo === TITULO ? "top" : "middle" }));
  if (c.documento) s.addText(c.documento, txt({ x: 0.54, y: 3.16, w: 5.6, h: 0.3, fontSize: 12, color: COR.texto }));
  const p = /^(.*?)\s*(\([^()]*\))$/.exec(c.subtitulo), curto = c.subtitulo.length <= 28;      // o que vem entre parênteses no fim sai menor
  if (c.subtitulo) s.addText(p && curto ? [{ text: p[1] + " ", options: { fontSize: 24, bold: true } }, { text: p[2], options: { fontSize: 16 } }]
    : [{ text: c.subtitulo, options: { fontSize: curto ? 22 : 15, bold: true } }], txt({ x: 0.54, y: 3.8, w: 5.6, h: 0.55, valign: "middle" }));
  s.addText(c.dataCapa, txt({ x: 0.54, y: 4.37, w: 5.6, h: 0.33, fontSize: 14, color: COR.texto }));
}

function slideCurva(pptx, m) {
  const s = pptx.addSlide({ masterName: "Conteudo" }), M = m.mensal;
  s.addText(`GESTÃO DO CONTRATO – ${m.nome.toUpperCase()}`, { placeholder: "titulo" });
  s.addShape(pptx.ShapeType.rect, { x: 0.55, y: 1.5, w: 12.23, h: 5.3, fill: { color: "FFFFFF" }, line: { color: "FFFFFF" }, objectName: "Fundo do gráfico" });
  const curvas = [M.lb, M.tend, M.real].map((v) => aparar(v)), i0 = Math.max(0, M.rot.findIndex((_, i) => curvas.some((v) => v[i] != null)));   // começa no 1º mês com valor
  const [lb, tend, real] = curvas.map((v) => v.slice(i0)), meses = M.rot.slice(i0), n = meses.length, rot = Math.max(7, Math.min(10, Math.floor(210 / n)));
  const linha = (nome, vals, cor, pos, lineSize = 2) => ({ type: pptx.ChartType.line, data: [{ name: nome, labels: meses, values: vals }],
    options: { chartColors: [cor], lineSize, lineDataSymbolSize: 5, showValue: true, dataLabelPosition: pos, dataLabelColor: cor, dataLabelFontSize: rot, dataLabelFontFace: FONTE,
      dataLabelFormatCode: "0.00%" } });
  s.addChart([
    linha("LB % acum.", lb, COR.lb, "t"), linha("Tendência % acum.", tend, COR.tend, "b", 1.5), linha("Real % acum.", real, COR.real, "b"),
  ], { x: 0.6, y: 1.55, w: 12.13, h: 5.2, objectName: `Curva de avanço – ${m.nome}`, altText: `Curva de avanço acumulado de ${m.nome}: linha de base, real e tendência por mês`,
    showLegend: true, legendPos: "b", legendFontFace: FONTE, legendFontSize: 11, legendColor: COR.texto, displayBlanksAs: "gap",
    catAxisLabelFontFace: FONTE, catAxisLabelFontSize: Math.max(7, Math.min(11, Math.floor(216 / n))), catAxisLabelColor: COR.marca, catAxisLabelFontBold: true, catGridLine: { style: "none" },
    valAxisMinVal: -0.1, valAxisMaxVal: 1.05, valAxisMajorUnit: 0.1, valAxisLabelFormatCode: "0%;;0%", catAxisLabelPos: "low", catAxisLineShow: false,      // folga embaixo do 0%: os rótulos não encostam no eixo
    valAxisLabelFontFace: FONTE, valAxisLabelFontSize: 9, valAxisLabelColor: COR.cinza, valAxisLineShow: false, valGridLine: { color: COR.grade, size: 0.5 } });

  // semanas: canto de cima, onde a curva acumulada ainda está embaixo; se ela sobe logo no começo, vão para baixo
  const cedo = Math.max(lb[Math.floor(n * 0.35)] ?? 0, real[Math.floor(n * 0.35)] ?? 0) > 0.5;
  const cel = (t, o = {}) => ({ text: t, options: { fontFace: FONTE, fontSize: 11, align: "center", valign: "middle", color: COR.marca, ...o } });
  const lin = (nome, f, fundo, cor) => [cel(nome, { bold: true, align: "left", fill: { color: fundo }, fontSize: 10 }), ...m.semanas.map((w) => cel(f(w), { fill: { color: fundo }, ...(cor ? { color: corDesvio(w.desv) } : {}) }))];
  s.addTable([
    ["", ...m.semanas.map((w) => fDataC(w.fim) + "/" + fData(w.fim).slice(-2))].map((t) => cel(t, { bold: true, color: "FFFFFF", fill: { color: COR.marca }, fontSize: 10 })),
    lin("LB", (w) => fP(w.lb), COR.l1), lin("REAL", (w) => fP(w.real), COR.l2), lin("DESVIO", (w) => fP(w.desv), COR.l1, true),
  ], { x: cedo ? 5.1 : 1.3, y: cedo ? 4.5 : 1.95, w: 0.95 + 0.85 * m.semanas.length, colW: [0.95, ...m.semanas.map(() => 0.85)], rowH: 0.3, margin: [0, 0.05, 0, 0.05], border: { type: "solid", pt: 0.75, color: "FFFFFF" }, objectName: "Semanas" });

  const dv = m.acReal - m.acPrev;
  s.addText([
    { text: "Progresso Físico Acumulado", options: { fontSize: 12, bold: true, color: "000000", breakLine: true } },
    { text: fP(m.acReal), options: { fontSize: 26, fontFace: "Bahnschrift", color: dv < -5e-5 ? "D64550" : COR.pos, breakLine: true } },
    { text: `Planejado: ${fP(m.acPrev)} `, options: { fontSize: 10, color: COR.texto } }, { text: `(${fP(dv)})`, options: { fontSize: 10, bold: true, color: corDesvio(dv) } },
  ], { shape: pptx.ShapeType.roundRect, rectRadius: 0.06, x: 9.75, y: 4.55, w: 2.65, h: 1.05, fill: { color: "FFFFFF" }, line: { color: "D9D9D9", width: 0.75 }, align: "center", valign: "middle", fontFace: FONTE, margin: 2, objectName: "Progresso acumulado" });
  if (m.criticas) s.addText("*Atividades críticas no cronograma corrente.", txt({ x: 9.2, y: 4.27, w: 3.4, h: 0.25, fontSize: 10, color: COR.neg, align: "center" }));
}

function slideDesvios(pptx, m) {
  const s = pptx.addSlide({ masterName: "Conteudo" });
  s.addText(`GESTÃO DO CONTRATO – ${m.nome.toUpperCase()}`, { placeholder: "titulo" });
  s.addShape(pptx.ShapeType.rect, { x: 0.55, y: 1.64, w: 12.23, h: 5.08, fill: { color: "D9D9D9", transparency: 62 }, line: { color: "D9D9D9", transparency: 100 }, objectName: "Quadro" });
  s.addText("Principais Desvios", txt({ x: 0.92, y: 1.85, w: 6, h: 0.42, fontSize: 18, bold: true, italic: true, valign: "middle" }));
  if (!m.desvios.length) return void s.addText("Nenhuma atividade atrás do previsto.", txt({ x: 0.92, y: 2.6, w: 11.4, h: 0.5, fontSize: 16 }));
  const cab = (t) => ({ text: t, options: { bold: true, italic: true, align: "center", color: "FFFFFF", fill: { color: COR.marca }, fontSize: 16 } });
  s.addTable([[cab("Atividade"), cab("Desvio")], ...m.desvios.map((d, i) => { const fill = { color: i % 2 ? COR.l2 : COR.l1 };
    return [{ text: d.nome, options: { fill, color: "000000" } }, { text: fP(d.desvio), options: { fill, align: "center", bold: true, color: COR.neg } }]; })],
  { x: 0.92, y: 2.45, w: 11.48, colW: [9.6, 1.88], rowH: [0.48, ...m.desvios.map(() => 0.44)], fontFace: FONTE, fontSize: 12, valign: "middle", margin: [0, 0.1, 0, 0.1], border: { type: "solid", pt: 0.75, color: "FFFFFF" }, objectName: "Principais desvios" });
}

/* ---------- slides extras ---------- */
function slideTitulo(pptx, titulo, sub) {
  const s = pptx.addSlide({ masterName: "Conteudo" });
  s.addText(titulo, { placeholder: "titulo" });
  s.addShape(pptx.ShapeType.rect, { x: 0.55, y: 1.5, w: 12.23, h: 5.3, fill: { color: "FFFFFF" }, line: { color: "FFFFFF" }, objectName: "Fundo" });
  if (sub) s.addText(sub, txt({ x: 0.92, y: 1.62, w: 11.4, h: 0.42, fontSize: 18, bold: true, valign: "middle" }));
  return s;
}
/** Tabela listrada. cab: [título, largura]; linhas: células { t, cor?, bold? }; a 1ª coluna fica à esquerda. */
function tabela(s, cab, linhas, nome) {
  const h = Math.min(0.48, 4.45 / (linhas.length + 1));
  s.addTable([cab.map(([t]) => ({ text: t, options: { bold: true, align: "center", color: "FFFFFF", fill: { color: COR.marca } } })),
    ...linhas.map((l, i) => l.map((c, j) => ({ text: c.t, options: { fill: { color: i % 2 ? COR.l2 : COR.l1 }, color: c.cor || "000000", bold: !!c.bold, align: j ? "center" : "left" } })))],
  { x: 0.92, y: 2.15, w: cab.reduce((a, c) => a + c[1], 0), colW: cab.map((c) => c[1]), rowH: h, fontFace: FONTE, fontSize: h < 0.34 ? 11 : 13, valign: "middle", margin: [0, 0.1, 0, 0.1], border: { type: "solid", pt: 0.75, color: "FFFFFF" }, objectName: nome });
}
const eixos = (n) => ({ showLegend: true, legendPos: "b", legendFontFace: FONTE, legendFontSize: 11, legendColor: COR.texto,
  catAxisLabelFontFace: FONTE, catAxisLabelFontSize: Math.max(7, Math.min(11, Math.floor(216 / n))), catAxisLabelColor: COR.marca, catGridLine: { style: "none" },
  valAxisLabelFontFace: FONTE, valAxisLabelFontSize: 9, valAxisLabelColor: COR.cinza, valAxisLineShow: false, valGridLine: { color: COR.grade, size: 0.5 } });

function slideEfetivo(pptx, ef, tipo) {
  const s = slideTitulo(pptx, "PLANEJAMENTO – RECURSOS", `Histograma de Mão de Obra ${tipo === "MOD" ? "Direta" : "Indireta"}`), rot = ef.ms.map(fMesC);
  const serie = (nome, de) => ({ name: nome, labels: rot, values: ef.ms.map((m) => de(m)?.[tipo] ?? null) });
  s.addChart(pptx.ChartType.bar, [ef.hist && serie("Previsto", ef.M.prev), serie("Real", ef.M.real)].filter(Boolean),
    { x: 0.6, y: 2.1, w: 12.13, h: 4.65, objectName: `Histograma ${tipo}`, altText: `Mão de obra ${tipo}: previsto e real por mês`, ...eixos(rot.length),
      barDir: "col", barGapWidthPct: 40, chartColors: ef.hist ? [COR.lb, COR.real] : [COR.real], showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "#,##0", dataLabelColor: COR.texto,
      dataLabelFontFace: FONTE, dataLabelFontSize: Math.max(7, Math.min(10, Math.floor(190 / rot.length))), valAxisLabelFormatCode: "#,##0" });
}

export const MARCOS_PAG = 12;
const partes = (l, n) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));
function slidePrazos(pptx, marcos, titulo = marcos.every((m) => /principa/i.test(m.grupo)) ? "Principais Marcos Contratuais" : "Marcos do Cronograma") {
  if (marcos.length > MARCOS_PAG) return partes(marcos, MARCOS_PAG).forEach((l) => slidePrazos(pptx, l, titulo));
  const s = slideTitulo(pptx, "PLANEJAMENTO – PRAZOS", titulo);
  if (!marcos.length) return void s.addText("Nenhum marco no cronograma publicado.", txt({ x: 0.92, y: 2.6, w: 11.4, h: 0.5, fontSize: 16 }));
  const d = (v) => (v == null ? "–" : fData(v));
  const desvio = (m) => { if (m.fim == null || m.blFim == null) return { t: "–" }; const n = m.fim - m.blFim, q = Math.abs(n);
    return n ? { t: `${n > 0 ? "+" : "−"}${q} ${q === 1 ? "dia" : "dias"}`, bold: true, cor: n > 0 ? COR.neg : COR.pos } : { t: "no prazo", cor: COR.pos }; };
  tabela(s, [["Marco", 5.08], ["Data prevista", 1.6], ["Data tendência", 1.7], ["Data real", 1.5], ["Desvio", 1.6]], marcos.map((m) => [{ t: m.nome }, { t: d(m.blFim) },
    { t: d(m.fim), ...(m.status !== 2 && m.fim > m.blFim && m.blFim != null ? { cor: COR.neg, bold: true } : {}) }, { t: m.status === 2 ? d(m.fim) : "–" }, desvio(m)]), "Marcos");
}

function slideAvancos(pptx, numeros) {
  tabela(slideTitulo(pptx, "PLANEJAMENTO – AVANÇOS E DESVIOS", "Avanço acumulado"), [["Curva", 5.38], ["Planejado", 2], ["Real", 2], ["Desvio", 2.1]],
    numeros.map((m) => [{ t: m.nome }, { t: fP(m.acPrev) }, { t: fP(m.acReal) }, { t: fP(m.acReal - m.acPrev), bold: true, cor: corDesvio(m.acReal - m.acPrev) }]), "Avanços e desvios");
}

const META_PPC = 0.85;                                 // a meta da reunião de progresso
const nSemana = (F, inicio) => Math.round((domingo(isoParaDia(inicio)) - F.s0) / 7) + 1;
const cortar = (t, n) => (t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t);

function slidePpc(pptx, F, ppc) {
  // uma coluna vazia em cada ponta: a linha da meta passa das barras e aparece mesmo com uma semana só
  const s = slideTitulo(pptx, "PLANEJAMENTO", "Acompanhamento de PPC"), rot = [" ", ...ppc.map((p) => `S-${nSemana(F, p.inicio)}\n${fDataC(semanaObra(p.inicio)[1])}`), " "], v = (f) => [null, ...ppc.map((p) => (f(p.ppc) ? p.ppc : null)), null];
  const barra = (nome, vals) => ({ name: nome, labels: rot, values: vals });
  s.addChart([
    { type: pptx.ChartType.bar, data: [barra("PPC na meta", v((x) => x >= META_PPC)), barra("PPC abaixo da meta", v((x) => x < META_PPC))],
      options: { barDir: "col", barGrouping: "clustered", barOverlapPct: 100, barGapWidthPct: 70, chartColors: [COR.lb, "C00000"], showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "0.00%", dataLabelColor: COR.texto, dataLabelFontFace: FONTE, dataLabelFontSize: 11 } },
    { type: pptx.ChartType.line, data: [barra(`Meta ${fP(META_PPC, 0)}`, rot.map(() => META_PPC))], options: { chartColors: [COR.tend], lineSize: 2.25, lineDash: "sysDash", lineDataSymbol: "none", showValue: false } },
  ], { x: 0.6, y: 2.1, w: 12.13, h: 4.65, objectName: "PPC", altText: "PPC por semana e a meta", ...eixos(rot.length), valAxisMinVal: 0, valAxisMaxVal: 1.1, valAxisMajorUnit: 0.2, valAxisLabelFormatCode: "0%" });
}

/** Tamanho da letra e linhas de cada slide do quadro. Estimativa pela largura média da letra (Open Sans), com folga. */
function paginarEntregas(semana) {
  const l = linhasEntregas(semana), alt = (x, pt) => Math.ceil(((x.titulo?.length || 0) + 2 + x.itens.reduce((a, i) => a + i.nome.length + 7 + (i.causa ? i.causa.length + 3 : 0), 0)) / (1300 / pt));
  const cabe = (pt) => Math.floor(258 / (pt * 1.25)), soma = (pt) => l.reduce((a, x) => a + alt(x, pt), 0);
  const pt = [14, 13, 12, 11, 10].find((p) => soma(p) <= cabe(p)) ?? 11, pags = [[]];
  let n = 0;
  for (const x of l) { const a = alt(x, pt); if (n && n + a > cabe(pt)) { pags.push([]); n = 0; } pags.at(-1).push(x); n += a; }
  return { pt, pags };
}
export const paginasFeitas = (semana) => paginarEntregas(semana).pags.length;
/** Entregas da semana que se encerrou, no quadro da reunião: números à esquerda, [✔] e [X] à direita. */
function slidesFeitas(pptx, semana) {
  const r = apurarPPC(semana), { pt, pags } = paginarEntregas(semana), [a, b] = semanaObra(semana.inicio).map((d) => fDataC(d) + "/" + fData(d).slice(-2));
  const caixa = (s, x, w, nome) => s.addShape(pptx.ShapeType.rect, { x, y: 1.84, w, h: 5.0, fill: { color: "D9D9D9", transparency: 62 }, line: { color: "D9D9D9", transparency: 100 }, objectName: nome });
  pags.forEach((l, i) => {
    const s = pptx.addSlide({ masterName: "Conteudo" });
    s.addText("CONSTRUÇÃO – PROGRAMAÇÃO SEMANAL", { placeholder: "titulo" });
    caixa(s, 0.55, 2.12, "Quadro dos números"); caixa(s, 2.79, 9.99, "Quadro das atividades");
    s.addShape(pptx.ShapeType.line, { x: 2.73, y: 1.91, w: 0, h: 4.86, line: { color: COR.marca, width: 1 }, objectName: "Divisória" });
    s.addText("Entregas da Semana", txt({ x: 0.79, y: 2, w: 1.8, h: 0.75, fontSize: 18, bold: true, valign: "middle" }));
    [[r.programadas, "Previstas", "DAE3F3", "B4C7E7"], [r.concluidas, "Entregues", "C5E0B4", "C5E0B4"], [r.nao, "Não atingidas", "F8CBAD", COR.neg], [fP(r.ppc), "PPC", "FFFFFF", r.ppc < META_PPC ? COR.neg : COR.pos]].forEach(([n, t, cor, borda], k) =>
      s.addText([{ text: String(n), options: { fontSize: 22, bold: true, breakLine: true } }, { text: t, options: { fontSize: 12, bold: true } }],
        { shape: pptx.ShapeType.roundRect, rectRadius: 0.06, x: 0.79, y: 2.83 + k * 0.99, w: 1.64, h: 0.9, fill: { color: cor }, line: { color: borda, width: 1 }, align: "center", valign: "middle", fontFace: FONTE, color: COR.marca, margin: 2, objectName: t }));
    s.addText([{ text: "Follow-up", options: { italic: true } }, { text: " da semana", options: { breakLine: true } }, { text: `(${a} - ${b})${pags.length > 1 ? ` – ${i + 1}/${pags.length}` : ""}` }], txt({ x: 3.02, y: 2, w: 9.4, h: 0.75, fontSize: 18, bold: true, valign: "middle" }));
    const runs = [];
    for (const x of l) {
      if (x.titulo) runs.push({ text: x.titulo + ": " });
      x.itens.forEach((t, k) => {
        runs.push({ text: "[" }, t.concl === "S" ? { text: "✔", options: { bold: true, fontFace: "Segoe UI Symbol" } } : t.concl === "N" ? { text: "X", options: { bold: true, color: COR.neg } } : { text: "  " }, { text: `]\u00a0${t.nome.length > 18 ? t.nome : t.nome.replace(/ /g, "\u00a0")}` });
        if (t.concl === "N" && t.causa) runs.push({ text: ` (${t.causa})`, options: { color: COR.cinza, italic: true } });
        if (k < x.itens.length - 1) runs.push({ text: "   " });
      });
      runs.at(-1).options = { ...runs.at(-1).options, breakLine: true };
    }
    s.addText(runs, txt({ x: 3.02, y: 2.83, w: 9.55, h: 3.6, fontSize: pt, valign: "top", objectName: "Atividades" }));
    const st = r.ppc >= META_PPC ? "Meta Semanal Atingida" : r.concluidas ? "Meta Semanal Parcialmente Atingida" : "Meta Semanal Não Atingida";
    s.addText([{ text: "Status: ", options: { bold: true } }, { text: st + (r.pendentes ? ` · ${r.pendentes} sem resposta` : "") }], txt({ x: 3.02, y: 6.45, w: 9.55, h: 0.32, fontSize: 13, valign: "middle", objectName: "Status" }));
  });
}

const PROG_PAG = 20;
/** Atividades de cada slide da programação, na ordem da planilha. */
export const paginasProg = (semana) => partes(daSemana(semana), PROG_PAG);
/** Programação da semana em barras: disciplina à esquerda e, de segunda a domingo, a meta de cada dia dentro da barra. */
function slidesProg(pptx, F, semana) {
  const pags = paginasProg(semana), [seg, dom] = semanaObra(semana.inicio);         // o 1º domingo da planilha é uma coluna oculta: já é da semana anterior
  const dias = Array.from({ length: dom - seg + 1 }, (_, i) => seg + i), num = (v) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  const cab = (t, o = {}) => ({ text: t, options: { bold: true, align: "center", color: "FFFFFF", fill: { color: COR.marca }, ...o } });
  pags.forEach((l, i) => {
    const s = slideTitulo(pptx, "PLANEJAMENTO – PROGRAMAÇÃO SEMANAL", `S${nSemana(F, semana.inicio)} · ${fDataC(seg)} a ${fDataC(dom)}${pags.length > 1 ? ` – ${i + 1}/${pags.length}` : ""}`);
    const linhas = l.map((x, k) => {
      const fill = { color: k % 2 ? "F5F6FB" : "FFFFFF" }, cels = [], un = x.un ? ` ${x.un}` : "";
      if (!k || l[k - 1].disc !== x.disc) { let n = 1; while (l[k + n]?.disc === x.disc) n++;
        cels.push({ text: x.disc || "–", options: { rowspan: n, bold: true, align: "center", color: COR.marca, fill: { color: COR.l1 } } }); }
      const nome = cortar(x.nome, 58);
      cels.push({ text: nome, options: { color: "000000", fill } },
        { text: cortar((x.resp || "–").replace(/\s*\n\s*/g, " / ").replace(/\s+/g, " "), 34), options: { align: "center", color: COR.texto, fontSize: 8, fill } },
        { text: x.metaSem == null ? "–" : num(x.metaSem) + un, options: { align: "center", bold: true, color: COR.marca, fill } });
      const v = dias.map((d) => x.dias[diaParaISO(d)]);
      for (let d = 0; d < v.length;) {
        if (v[d] == null) { cels.push({ text: "", options: { fill } }); d++; continue; }
        let n = 1; while (v[d + n] === v[d]) n++;
        const marca = v[d] === 1 && x.metaDia && x.metaDia !== 1;                    // "■" na planilha: dia marcado, sem quantidade
        cels.push({ text: marca ? "" : num(v[d]) + (n > 1 ? `${un}/dia` : un), options: { ...(n > 1 ? { colspan: n } : { margin: 0 }), align: "center", bold: true, color: "FFFFFF", fontSize: n > 1 ? 8 : 7, fill: { color: "2F6DB5" } } }); d += n;
      }
      return cels;
    });
    const wDia = 3.9 / dias.length, h = Math.min(0.32, 4.2 / l.length);
    s.addTable([[cab("Disciplina"), cab("Atividade", { align: "left" }), cab("Responsável"), cab("Meta"), ...dias.map((d) => cab(`${["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][(d + 4) % 7]}\n${fDataC(d)}`, { fontSize: 8 }))], ...linhas],
      { x: 0.75, y: 2.12, w: 11.83, colW: [1, 4.33, 1.78, 0.82, ...dias.map(() => wDia)], rowH: [0.36, ...l.map(() => h)], fontFace: FONTE, fontSize: 9, valign: "middle", margin: [0, 0.06, 0, 0.06], border: { type: "solid", pt: 1.5, color: "FFFFFF" }, objectName: "Programação semanal" });
  });
}

export const RODAPE = "Consórcio Santa Dulce · Planejamento e Controle de Custos";
export const TITULO = "REUNIÃO DE PROGRESSO";
const periodo = (F) => limitesSemana(F.s0 + 7 * F.ref).map(fDataC).join(" a ");
export const subtituloPadrao = (F) => `SEMANA ${F.ref + 1} (${periodo(F)})`;

/** Monta a apresentação. F: cronograma preparado (js/curvas.js); numeros: resultados de calcular(), na ordem dos slides.
    extras: os que entram, { ef, marcos, avancos: true, prog: semana, ppc: [{inicio, ppc}], feitas: semana apurada }; os que faltarem não viram slide. */
export function montarPptx(PptxGenJS, F, numeros, { titulo = TITULO, subtitulo = subtituloPadrao(F), documento = "", rodape = RODAPE, hoje = new Date(), extras = {} } = {}) {
  const pptx = new PptxGenJS(); pptx.layout = "LAYOUT_WIDE";
  pptx.title = `${titulo} – Semana ${F.ref + 1}`; pptx.company = "Consórcio Santa Dulce"; pptx.theme = { headFontFace: FONTE, bodyFontFace: FONTE };
  layouts(pptx, [rodape, hoje.toLocaleDateString("pt-BR")].filter(Boolean).join(" · "));
  capa(pptx, { titulo, subtitulo, documento,
    dataCapa: hoje.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" }).replace(/ de /g, " ").toUpperCase() });
  if (extras.ef) for (const t of ["MOD", "MOI"]) slideEfetivo(pptx, extras.ef, t);
  if (extras.marcos) slidePrazos(pptx, extras.marcos);
  if (extras.avancos && numeros.length) slideAvancos(pptx, numeros);
  for (const m of numeros) { if (m.mensal) slideCurva(pptx, m); slideDesvios(pptx, m); }
  if (extras.feitas) slidesFeitas(pptx, extras.feitas);
  if (extras.ppc?.length) slidePpc(pptx, F, extras.ppc);
  if (extras.prog) slidesProg(pptx, F, extras.prog);
  return pptx;
}

/** Curva de avanço (XML do gráfico): no mês em que o real ou a tendência passa a LB, os rótulos trocam de lado para não se
    cruzarem; e o real e a tendência com o mesmo valor (último mês fechado) ficam com um rótulo só. */
export function trocarRotulos(xml) {
  if (!xml.includes("<c:v>LB % acum.</c:v>")) return xml;
  const sers = xml.match(/<c:ser>.*?<\/c:ser>/gs), vals = sers.map((s) => new Map([...s.slice(s.indexOf("<c:val>")).matchAll(/<c:pt idx="(\d+)"><c:v>([^<]+)<\/c:v>/g)].map((m) => [+m[1], +m[2]])));
  const [lb, tend, real] = vals, acima = (i) => lb.has(i) && Math.max(tend.get(i) ?? 0, real.get(i) ?? 0) > lb.get(i) + 5e-5;
  sers.forEach((s, k) => {
    const pontos = [...vals[k].keys()].map((i) => {
      if (k === 1 && real.has(i) && Math.abs(real.get(i) - tend.get(i)) < 5e-5) return `<c:dLbl><c:idx val="${i}"/><c:delete val="1"/></c:dLbl>`;
      if (!acima(i)) return "";
      const corpo = /<c:dLbls>(.*?)<\/c:dLbls>/s.exec(s)[1].replace(/<c:showLeaderLines[^>]*>/, "").replace(/<c:dLblPos val="\w+"\/>/, `<c:dLblPos val="${k ? "t" : "b"}"/>`);
      return `<c:dLbl><c:idx val="${i}"/>${corpo}</c:dLbl>`;
    }).join("");
    if (pontos) xml = xml.replace(s, () => s.replace("<c:dLbls>", () => "<c:dLbls>" + pontos));
  });
  return xml;
}

/** Gera e baixa o arquivo. */
export async function baixarPptx(F, numeros, op) {
  await script(new URL("./pptxgen-4.0.1.bundle.js", import.meta.url).href);
  const { PptxGenJS, JSZip } = window;
  const zip = await JSZip.loadAsync(await montarPptx(PptxGenJS, F, numeros, op).write({ outputType: "blob" }));
  for (const k of Object.keys(zip.files)) if (zip.files[k].dir) delete zip.files[k];      // pastas vazias no zip atrapalham abrir pelo SharePoint
  for (const k of Object.keys(zip.files)) if (/^ppt\/charts\/chart\d+\.xml$/.test(k)) zip.file(k, trocarRotulos(await zip.file(k).async("string")));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await zip.generateAsync({ type: "blob", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }));
  const nome = (op.titulo || TITULO).normalize("NFD").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "_");
  a.download = `${op.titulo === TITULO || !nome ? "Reuniao_de_Progresso" : nome}_S${String(F.ref + 1).padStart(2, "0")}.pptx`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
