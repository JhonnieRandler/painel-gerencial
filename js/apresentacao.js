/* Apresentação em PowerPoint no visual da reunião de progresso do consórcio: capa e, para cada modelo de curva
   (js/modelos.js), um slide com a curva mensal e as 4 últimas semanas e outro com os principais desvios.
   Gráficos e tabelas são do próprio PowerPoint (dá para editar). PptxGenJS: cópia em js/, baixada só ao gerar.
   Medidas em polegadas (13,33 × 7,5), tiradas da apresentação de vocês. */
import { fP, fData, fDataC, aparar } from "./util.js";
import { limitesSemana } from "./p6.js";
import { script } from "../../controles/js/sessao.js";

const COR = { marca: "00144D", lb: "0B2545", real: "00B06B", tend: "ED7D31", neg: "FF0000", pos: "00A651", cinza: "6B7280", texto: "404040", l1: "CFD5EA", l2: "E9EBF5", grade: "E3E3E3" };
const FONTE = "Open Sans";
const corDesvio = (v) => (v < -5e-5 ? COR.neg : COR.pos);
const txt = (o) => ({ fontFace: FONTE, color: COR.marca, margin: 0, isTextBox: true, ...o });

function layouts(pptx, hoje) {
  pptx.defineSlideMaster({ title: "Capa", background: { path: "img/ppt-capa.jpg" } });
  pptx.defineSlideMaster({
    title: "Conteudo", background: { path: "img/ppt-fundo.jpg" },
    objects: [
      { placeholder: { options: { name: "titulo", type: "title", x: 0.55, y: 0.5, w: 12.2, h: 0.75, fontFace: FONTE, fontSize: 32, bold: true, color: COR.marca, align: "left", valign: "middle", margin: 0, fit: "shrink" }, text: "" } },
      { text: { text: `Consórcio Santa Dulce · Planejamento e Controle de Custos · ${hoje}`, options: txt({ x: 0.95, y: 6.95, w: 7.5, h: 0.41, fontSize: 9, color: COR.cinza, valign: "middle" }) } },
    ],
    slideNumber: { x: 0.55, y: 6.95, w: 0.4, h: 0.41, fontFace: FONTE, fontSize: 9, color: COR.cinza, align: "left", valign: "middle", margin: 0 },
  });
}

function capa(pptx, c) {
  const s = pptx.addSlide({ masterName: "Capa" });
  s.addText([{ text: "REUNIÃO DE", options: { fontSize: 24, breakLine: true } }, { text: "PROGRESSO", options: { fontSize: 44 } }], txt({ x: 0.52, y: 1.85, w: 5.7, h: 1.25, bold: true, valign: "top" }));
  if (c.documento) s.addText(c.documento, txt({ x: 0.54, y: 3.16, w: 5.6, h: 0.3, fontSize: 12, color: COR.texto }));
  s.addText([{ text: `SEMANA ${c.semana} `, options: { fontSize: 24, bold: true } }, { text: `(${c.periodo})`, options: { fontSize: 16 } }], txt({ x: 0.54, y: 3.85, w: 5.6, h: 0.5 }));
  s.addText(c.dataCapa, txt({ x: 0.54, y: 4.37, w: 5.6, h: 0.33, fontSize: 14, color: COR.texto }));
}

function slideCurva(pptx, m) {
  const s = pptx.addSlide({ masterName: "Conteudo" }), M = m.mensal;
  s.addText(`GESTÃO DO CONTRATO – ${m.nome.toUpperCase()}`, { placeholder: "titulo" });
  s.addShape(pptx.ShapeType.rect, { x: 0.55, y: 1.5, w: 12.23, h: 5.3, fill: { color: "FFFFFF" }, line: { color: "FFFFFF" }, objectName: "Fundo do gráfico" });
  const curvas = [M.lb, M.tend, M.real].map((v) => aparar(v)), i0 = Math.max(0, M.rot.findIndex((_, i) => curvas.some((v) => v[i] != null)));   // começa no 1º mês com valor
  const [lb, tend, real] = curvas.map((v) => v.slice(i0)), meses = M.rot.slice(i0), n = meses.length, rot = Math.max(7, Math.min(10, Math.floor(210 / n)));
  // rótulo embaixo do ponto some abaixo de 2%: cairia em cima dos meses
  const linha = (nome, vals, cor, pos, lineSize = 2) => ({ type: pptx.ChartType.line, data: [{ name: nome, labels: meses, values: vals }],
    options: { chartColors: [cor], lineSize, lineDataSymbolSize: 5, showValue: true, dataLabelPosition: pos, dataLabelColor: cor, dataLabelFontSize: rot, dataLabelFontFace: FONTE,
      dataLabelFormatCode: pos === "b" ? "[>=0.02]0.00%;" : "0.00%" } });
  s.addChart([
    linha("LB % acum.", lb, COR.lb, "t"), linha("Tendência % acum.", tend, COR.tend, "b", 1.5), linha("Real % acum.", real, COR.real, "b"),
  ], { x: 0.6, y: 1.55, w: 12.13, h: 5.2, objectName: `Curva de avanço – ${m.nome}`, altText: `Curva de avanço acumulado de ${m.nome}: linha de base, real e tendência por mês`,
    showLegend: true, legendPos: "b", legendFontFace: FONTE, legendFontSize: 11, legendColor: COR.texto, displayBlanksAs: "gap",
    catAxisLabelFontFace: FONTE, catAxisLabelFontSize: Math.max(7, Math.min(11, Math.floor(216 / n))), catAxisLabelColor: COR.marca, catAxisLabelFontBold: true, catGridLine: { style: "none" },
    valAxisMinVal: 0, valAxisMaxVal: 1.05, valAxisMajorUnit: 0.2, valAxisLabelFormatCode: "0%", valAxisLabelFontFace: FONTE, valAxisLabelFontSize: 9, valAxisLabelColor: COR.cinza, valAxisLineShow: false, valGridLine: { color: COR.grade, size: 0.5 } });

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
    { text: fP(m.acReal), options: { fontSize: 24, color: dv < -5e-5 ? "D64550" : COR.pos, breakLine: true } },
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

/** Monta a apresentação. F: cronograma preparado (js/curvas.js); numeros: resultados de calcular(), na ordem dos slides. */
export function montarPptx(PptxGenJS, F, numeros, { documento = "", hoje = new Date() } = {}) {
  const pptx = new PptxGenJS(); pptx.layout = "LAYOUT_WIDE";
  pptx.title = `Reunião de Progresso – Semana ${F.ref + 1}`; pptx.company = "Consórcio Santa Dulce"; pptx.theme = { headFontFace: FONTE, bodyFontFace: FONTE };
  const [a, b] = limitesSemana(F.s0 + 7 * F.ref);
  layouts(pptx, hoje.toLocaleDateString("pt-BR"));
  capa(pptx, { semana: F.ref + 1, periodo: `${fDataC(a)} a ${fDataC(b)}`, documento,
    dataCapa: hoje.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" }).replace(/ de /g, " ").toUpperCase() });
  for (const m of numeros) { if (m.mensal) slideCurva(pptx, m); slideDesvios(pptx, m); }
  return pptx;
}

/** Gera e baixa o arquivo. */
export async function baixarPptx(F, numeros, op) {
  await script(new URL("./pptxgen-4.0.1.bundle.js", import.meta.url).href);
  const { PptxGenJS, JSZip } = window;
  const zip = await JSZip.loadAsync(await montarPptx(PptxGenJS, F, numeros, op).write({ outputType: "blob" }));
  for (const k of Object.keys(zip.files)) if (zip.files[k].dir) delete zip.files[k];      // pastas vazias no zip atrapalham abrir pelo SharePoint
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await zip.generateAsync({ type: "blob", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }));
  a.download = `Reuniao_de_Progresso_S${String(F.ref + 1).padStart(2, "0")}.pptx`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
