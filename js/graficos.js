/* Gráficos em SVG, sem bibliotecas: linhas (curva S) e colunas agrupadas (avanço semanal).
   Regras (guia de visualização): um eixo só, marcas finas (linhas de 2 px, colunas com topo arredondado e
   2 px de folga entre elas), grade discreta, legenda acima, rótulo direto no fim das linhas e dica ao
   passar o mouse com todos os valores daquele ponto. Cores pelos papéis em css/app.css (--s-prev etc.).
   Textos vindos dos dados entram sempre por textContent. */
const NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs = {}, pai) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
  if (pai) pai.appendChild(e);
  return e;
};
const txt = (pai, x, y, s, attrs = {}) => { const t = el("text", { x, y, ...attrs }, pai); t.textContent = s; return t; };

/** Dica flutuante (um elemento #dica na página). linhas: [{cor, nome, valor, tracejado}] */
function mostrarDica(ev, titulo, linhas) {
  const d = document.getElementById("dica");
  d.replaceChildren();
  const h = document.createElement("div"); h.className = "dica-t"; h.textContent = titulo; d.appendChild(h);
  for (const l of linhas) {
    const r = document.createElement("div"); r.className = "dica-l";
    const k = document.createElement("i"); k.className = "chave" + (l.tracejado ? " tr" : ""); k.style.setProperty("--c", l.cor);
    const v = document.createElement("b"); v.textContent = l.valor;
    const n = document.createElement("span"); n.textContent = l.nome;
    r.append(k, v, n); d.appendChild(r);
  }
  d.hidden = false;
  const W = d.offsetWidth, H = d.offsetHeight;
  let x = ev.clientX + 14, y = ev.clientY + 14;
  if (x + W > innerWidth - 8) x = ev.clientX - W - 14;
  if (y + H > innerHeight - 8) y = ev.clientY - H - 14;
  d.style.left = x + "px"; d.style.top = y + "px";
}
const esconderDica = () => { document.getElementById("dica").hidden = true; };

/** Legenda (HTML) acima do gráfico. */
export function legenda(cont, series) {
  cont.replaceChildren();
  for (const s of series) {
    const i = document.createElement("span"); i.className = "leg";
    const k = document.createElement("i"); k.className = "chave" + (s.tracejado ? " tr" : "") + (s.barra ? " bar" : ""); k.style.setProperty("--c", s.cor);
    const n = document.createElement("span"); n.textContent = s.nome;
    i.append(k, n); cont.appendChild(i);
  }
}

/** Escala "bonita" para o máximo. */
function teto(max) {
  if (!(max > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(max)), m = max / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}

/**
 * Linhas. opts: { n, rotX(i) -> texto da dica, ticks: [{i, rot}], series: [{nome, cor, vals, tracejado}],
 *   yMax, fmtY, marcaI (linha vertical do corte), marcaRot, rotulos: [i] (valores escritos nesses pontos), margemE, margemD,
 *   fimAcima (rótulo do ponto final em cima do ponto, sem reservar margem à direita) }
 */
export function linhas(cont, opts) {
  const W = Math.max(320, cont.clientWidth), H = cont.clientHeight || 320;
  const m = { l: opts.margemE ?? 46, r: opts.margemD ?? (opts.rotulos || opts.fimAcima ? 24 : 92), t: opts.rotulos || opts.fimAcima ? 18 : 12, b: opts.rotulos ? 42 : 26 };      // com rótulos: folga embaixo do zero, para não encostarem nos meses
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const { n, series, fmtY } = opts;
  const yMax = opts.yMax ?? teto(Math.max(...series.flatMap((s) => s.vals.filter((v) => v != null))));
  const X = (i) => m.l + (n <= 1 ? 0 : (i / (n - 1)) * iw), Y = (v) => m.t + ih - (v / yMax) * ih;
  const svg = el("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: "svg-graf" });
  // grade e eixo Y
  const g = el("g", { class: "grade" }, svg);
  for (let k = 0; k <= 4; k++) {
    const v = (yMax * k) / 4, y = Y(v);
    el("line", { x1: m.l, x2: m.l + iw, y1: y, y2: y, class: k === 0 ? "base" : "" }, g);
    txt(g, m.l - 6, y + 4, fmtY(v), { "text-anchor": "end", class: "eixo" });
  }
  for (const t of opts.ticks || []) txt(g, X(t.i), H - 8, t.rot, { "text-anchor": "middle", class: "eixo" });
  // corte
  if (opts.marcaI != null) {
    el("line", { x1: X(opts.marcaI), x2: X(opts.marcaI), y1: m.t, y2: m.t + ih, class: "corte" }, svg);
    txt(svg, X(opts.marcaI) + 4, m.t + 10, opts.marcaRot || "corte", { class: "eixo corte-rot" });
  }
  // séries
  const fins = [];
  for (const s of series) {
    let d = "", ultimo = null;
    s.vals.forEach((v, i) => { if (v == null) return; d += (d && ultimo === i - 1 ? "L" : "M") + X(i).toFixed(1) + "," + Y(v).toFixed(1); ultimo = i; });
    if (!d) continue;
    el("path", { d, fill: "none", stroke: s.cor, "stroke-width": 2, "stroke-dasharray": s.tracejado ? "6 4" : null, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
    fins.push({ s, i: ultimo, y: Y(s.vals[ultimo]) });
  }
  // rótulos em pontos escolhidos (ex.: fim de cada mês, como no Power BI): o maior valor acima do ponto, os outros
  // abaixo — no lugar dos rótulos de fim de linha. No mês que já tem real, a tendência é igual a ele e não leva rótulo
  if (opts.rotulos) {
    // tela estreita (celular): rótulos a cada k pontos para não se sobreporem; o último sempre fica
    const k = Math.ceil((opts.rotulos.length * 46) / iw), rots = opts.rotulos.filter((_, j, a) => k <= 1 || j % k === 0 || j === a.length - 1);
    for (const i of rots) {
      const vs = series.filter((s) => s.vals[i] != null && !(s.tracejado && series.some((o) => o.nome.startsWith("Real") && o.vals[i] != null))).sort((a, b) => b.vals[i] - a.vals[i]);
      let abaixo = 0;
      vs.forEach((s, k) => {
        const y = Y(s.vals[i]);
        el("circle", { cx: X(i), cy: y, r: 3, fill: s.cor, class: "ponto" }, svg);
        const ty = k === 0 ? y - 8 : y + 15 + 12 * abaixo++;
        txt(svg, X(i), ty, fmtY(s.vals[i]), { "text-anchor": "middle", class: "rot-pt", fill: s.cor });
      });
    }
    fins.length = 0;
  }
  // rótulo em cima do ponto final; perto da borda direita, alinhado pelo fim para não sair do gráfico
  if (opts.fimAcima) {
    // séries que terminam no mesmo ponto viram um rótulo só; rótulos que se encostam descem para baixo do ponto
    const grupos = [];
    for (const f of fins) {
      const x = X(f.i), y = Y(f.s.vals[f.i]), v = fmtY(f.s.vals[f.i]);
      el("circle", { cx: x, cy: y, r: 3.5, fill: f.s.cor, class: "ponto" }, svg);
      const g = grupos.find((o) => o.x === x && o.v === v);
      if (g) g.nomes.push(f.s.nome); else grupos.push({ x, y, v, nomes: [f.s.nome], cor: f.s.cor });
    }
    const postos = [];
    for (const g of grupos.sort((p, q) => p.y - q.y)) {
      const t = `${g.nomes.join(" · ")} ${g.v}`, w = t.length * 6.2, fim = g.x > m.l + iw * 0.8;
      const x0 = fim ? g.x + 3 - w : g.x - w / 2;
      const bate = (ty) => postos.some((o) => x0 < o.x1 && x0 + w > o.x0 && Math.abs(ty - o.y) < 13);
      let ty = g.y - 8;
      if (bate(ty)) ty = g.y + 17;
      while (bate(ty)) ty += 13;
      postos.push({ x0, x1: x0 + w, y: ty });
      txt(svg, fim ? g.x + 3 : g.x, ty, t, { "text-anchor": fim ? "end" : "middle", class: "rot-fim rot-pt" });
    }
    fins.length = 0;
  }
  // rótulos diretos no fim (afasta os que colidem)
  fins.sort((a, b) => a.y - b.y);
  for (let k = 1; k < fins.length; k++) if (fins[k].y - fins[k - 1].y < 14) fins[k].y = fins[k - 1].y + 14;
  for (const f of fins) {
    el("circle", { cx: X(f.i), cy: Y(f.s.vals[f.i]), r: 3.5, fill: f.s.cor, class: "ponto" }, svg);
    txt(svg, X(f.i) + 7, f.y + 4, `${f.s.nome} ${fmtY(f.s.vals[f.i])}`, { class: "rot-fim" });
  }
  // interação: mira vertical + dica com todas as séries
  const mira = el("line", { y1: m.t, y2: m.t + ih, class: "mira", visibility: "hidden" }, svg);
  const pontos = series.map((s) => el("circle", { r: 4, fill: s.cor, class: "ponto", visibility: "hidden" }, svg));
  const area = el("rect", { x: m.l, y: m.t, width: iw, height: ih, fill: "transparent" }, svg);
  area.addEventListener("pointermove", (ev) => {
    const r = svg.getBoundingClientRect();
    const i = Math.max(0, Math.min(n - 1, Math.round(((ev.clientX - r.left - m.l) / iw) * (n - 1))));
    mira.setAttribute("x1", X(i)); mira.setAttribute("x2", X(i)); mira.setAttribute("visibility", "visible");
    series.forEach((s, k) => {
      const v = s.vals[i];
      if (v == null) pontos[k].setAttribute("visibility", "hidden");
      else { pontos[k].setAttribute("cx", X(i)); pontos[k].setAttribute("cy", Y(v)); pontos[k].setAttribute("visibility", "visible"); }
    });
    mostrarDica(ev, opts.rotX(i), series.filter((s) => s.vals[i] != null).map((s) => ({ cor: s.cor, nome: s.nome, valor: fmtY(s.vals[i]), tracejado: s.tracejado })));
  });
  area.addEventListener("pointerleave", () => { mira.setAttribute("visibility", "hidden"); pontos.forEach((p) => p.setAttribute("visibility", "hidden")); esconderDica(); });
  cont.replaceChildren(svg);
}

/**
 * Colunas agrupadas. opts: { cats: [{rot, sub, dica}], series: [{nome, cor, vals}], fmtY, marcaCat (índice destacado),
 *   yMax (opcional: topo fixo do eixo, ex.: 1 = 100%), rotulos (valor em cima de cada coluna), fmtRot (formato do valor; padrão fmtY) }
 */
export function colunas(cont, opts) {
  const W = Math.max(320, cont.clientWidth), H = cont.clientHeight || 200;
  const m = { l: 46, r: 12, t: opts.rotulos ? 18 : 12, b: 34 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const { cats, series, fmtY, fmtRot = fmtY } = opts;
  const yMax = opts.yMax ?? teto(Math.max(1e-9, ...series.flatMap((s) => s.vals.filter((v) => v != null))));
  const Y = (v) => m.t + ih - (Math.max(0, v) / yMax) * ih;
  const svg = el("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: "svg-graf" });
  const g = el("g", { class: "grade" }, svg);
  for (let k = 0; k <= 4; k++) {
    const v = (yMax * k) / 4, y = Y(v);
    el("line", { x1: m.l, x2: m.l + iw, y1: y, y2: y, class: k === 0 ? "base" : "" }, g);
    txt(g, m.l - 6, y + 4, fmtY(v), { "text-anchor": "end", class: "eixo" });
  }
  const passo = iw / cats.length, grupo = Math.min(passo * 0.72, 56), bw = Math.max(3, (grupo - 2 * (series.length - 1)) / series.length);
  const kx = Math.max(1, Math.ceil(38 / passo));   // rótulos do eixo X a cada kx colunas quando não cabem
  const temRot = (ci) => ci === opts.marcaCat || (ci % kx === 0 && (opts.marcaCat == null || Math.abs(ci - opts.marcaCat) >= kx));
  cats.forEach((c, ci) => {
    const x0 = m.l + ci * passo + (passo - grupo) / 2;
    if (ci === opts.marcaCat) el("rect", { x: m.l + ci * passo + 1, y: m.t, width: passo - 2, height: ih, class: "cat-marca" }, svg);
    if (temRot(ci)) txt(svg, m.l + ci * passo + passo / 2, H - 19, c.rot, { "text-anchor": "middle", class: "eixo" + (ci === opts.marcaCat ? " forte" : "") });
    if (c.sub && temRot(ci)) txt(svg, m.l + ci * passo + passo / 2, H - 6, c.sub, { "text-anchor": "middle", class: "eixo fraco" });
    series.forEach((s, si) => {
      const v = s.vals[ci];
      if (v == null) return;
      const x = x0 + si * (bw + 2), y = Y(v), h = m.t + ih - y, rr = Math.min(4, bw / 2, h);
      const d = h <= 0.5 ? `M${x},${m.t + ih}h${bw}` :
        `M${x},${m.t + ih}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + bw - rr}Q${x + bw},${y} ${x + bw},${y + rr}V${m.t + ih}Z`;
      const b = el("path", { d, fill: s.cor, class: "barra", stroke: h <= 0.5 ? s.cor : null }, svg);
      if (opts.rotulos) txt(svg, x + bw / 2, y - 4, fmtRot(v), { "text-anchor": "middle", class: "rot-pt", fill: s.cor });
      const alvo = el("rect", { x: x - 1, y: m.t, width: bw + 2, height: ih, fill: "transparent" }, svg);
      alvo.addEventListener("pointermove", (ev) => {
        b.classList.add("sobre");
        mostrarDica(ev, c.dica || c.rot, series.map((t) => ({ cor: t.cor, nome: t.nome, valor: t.vals[ci] == null ? "—" : fmtRot(t.vals[ci]) })));
      });
      alvo.addEventListener("pointerleave", () => { b.classList.remove("sobre"); esconderDica(); });
    });
  });
  cont.replaceChildren(svg);
}
