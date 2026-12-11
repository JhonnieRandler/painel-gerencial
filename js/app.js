/* Painel Gerencial — telas.
   Painel: KPIs da semana, curva S (previsto x realizado x tendência), avanço semanal, avanço por EAP
   (no formato do relatório OPR: peso, mês anterior, semana, acumulado, peso x desvio), marcos e as
   atividades que mais pesam no desvio. Tudo sai do RETRATO da semana escolhida (firebase/gerencial.js).
   Fechar semana: lê os CSV do P6 no navegador (js/p6.js), calcula o retrato (js/calculos.js), mostra
   para conferir e publica. */
import { identificar, montarCronograma, NOMES_TIPO, isoParaDia } from "./p6.js";
import { calcularRetrato, acumAte } from "./calculos.js";
import { linhas, colunas, legenda } from "./graficos.js";

const $ = (s) => document.querySelector(s);
const DIA = 864e5;
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const nf = (d) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const fP = (v, d = 2) => (v == null || !Number.isFinite(v) ? "—" : nf(d).format(v * 100) + "%");
const fPP = (v, d = 2) => (v == null || !Number.isFinite(v) ? "—" : (v > 0 ? "+" : "") + nf(d).format(v * 100) + " p.p.");
const fRel = (v) => (v == null || !Number.isFinite(v) ? "—" : (v > 0 ? "+" : "") + nf(2).format(v * 100) + "%");
const fData = (dia) => (dia == null || !Number.isFinite(dia) ? "—" : new Date(dia * DIA).toLocaleDateString("pt-BR", { timeZone: "UTC" }));
const fDataC = (dia) => new Date(dia * DIA).toLocaleDateString("pt-BR", { timeZone: "UTC", day: "2-digit", month: "2-digit" });
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const fMes = (dia) => { const d = new Date(dia * DIA); return `${MES[d.getUTCMonth()]}/${String(d.getUTCFullYear()).slice(2)}`; };
const fBR = (iso) => fData(isoParaDia(iso));

const COR = () => { const cs = getComputedStyle(document.documentElement); const v = (k) => cs.getPropertyValue(k).trim(); return { prev: v("--s-prev"), real: v("--s-real"), tend: v("--s-tend") }; };

const ST = { G: null, indice: null, retrato: null, cache: new Map(), grupo: "", abertos: new Set(), grupoMarcos: null };

/* ======================================================================= início */
export async function iniciar({ G, indice }) {
  ST.G = G; ST.indice = indice;
  // abas
  document.querySelectorAll("#nav button").forEach((b) => b.onclick = () => abrirAba(b.dataset.tab));
  const aba = location.hash.slice(1);
  if (aba === "fechar") abrirAba("fechar");
  $("#selSemana").onchange = (e) => carregarSemana(e.target.value);
  $("#selGrupo").onchange = (e) => { ST.grupo = e.target.value; desenharCurvas(); };
  $("#selMarcos").onchange = (e) => { ST.grupoMarcos = e.target.value; desenharMarcos(); };
  let t; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(desenharCurvas, 120); }).observe($("#gCurva"));
  addEventListener("tema", () => desenharCurvas());
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => desenharCurvas());
  montarFechar();
  preencherSemanas();
  if (indice?.ultimo) await carregarSemana(indice.ultimo);
  else { $("#vazio").hidden = false; $("#painel").hidden = true; $("#fonte").textContent = "Nenhuma semana publicada"; }
}

function abrirAba(id) {
  document.querySelectorAll("#nav button").forEach((b) => b.classList.toggle("on", b.dataset.tab === id));
  document.querySelectorAll(".tab").forEach((s) => s.classList.toggle("on", s.id === "tab-" + id));
  history.replaceState(null, "", id === "painel" ? location.pathname : "#" + id);
  if (id === "painel") desenharCurvas();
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
}

/* ======================================================================= painel */
// semanas: índice i começa no domingo s0 + 7i e termina no sábado seguinte
const semIni = (r, i) => isoParaDia(r.s0) + 7 * i;
const semFim = (r, i) => semIni(r, i) + 6;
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
    if (!/\.csv$/i.test(f.name)) continue;
    const texto = await f.text();
    const tipo = identificar(f.name, texto);
    FX.arquivos = FX.arquivos.filter((a) => a.nome !== f.name);
    FX.arquivos.push({ nome: f.name, tam: f.size, texto, tipo, data: f.lastModified });
  }
  $("#fMsg").textContent = "";
  FX.cron = FX.retrato = null; $("#fPrevia").hidden = true;
  listarArquivos();
}

function listarArquivos() {
  const OBRIG = ["activities", "wbs", "real", "tend"];
  const tipos = Object.keys(NOMES_TIPO).filter((k) => k !== "quantidades?");
  const usados = new Map();
  for (const a of FX.arquivos) if (a.tipo && !usados.has(a.tipo)) usados.set(a.tipo, a);
  $("#fLista").innerHTML = FX.arquivos.length ? `<thead><tr><th>Arquivo</th><th class="num">Tamanho</th><th>Modificado</th><th>Reconhecido como</th><th></th></tr></thead><tbody>`
    + FX.arquivos.map((a, i) => `<tr><td>${esc(a.nome)}</td><td class="num">${nf(1).format(a.tam / 1048576)} MB</td><td>${new Date(a.data).toLocaleString("pt-BR")}</td>
      <td><select data-i="${i}"><option value="">(ignorar)</option>${tipos.map((t) => `<option value="${t}"${a.tipo === t ? " selected" : ""}>${esc(NOMES_TIPO[t])}</option>`).join("")}</select>
      ${a.tipo && usados.get(a.tipo) !== a ? '<span class="pill bad">repetido: vale o primeiro</span>' : ""}</td>
      <td><button class="btn sec sm" data-x="${i}">×</button></td></tr>`).join("") + "</tbody>" : "";
  $("#fLista").querySelectorAll("select").forEach((s) => s.onchange = () => { FX.arquivos[+s.dataset.i].tipo = s.value || null; FX.cron = null; $("#fPrevia").hidden = true; listarArquivos(); });
  $("#fLista").querySelectorAll("[data-x]").forEach((b) => b.onclick = () => { FX.arquivos.splice(+b.dataset.x, 1); FX.cron = null; $("#fPrevia").hidden = true; listarArquivos(); });
  const falta = OBRIG.filter((t) => !usados.has(t));
  const avisos = [];
  if (falta.length) avisos.push("Faltam: " + falta.map((t) => NOMES_TIPO[t]).join(", "));
  if (!usados.has("prev")) avisos.push("Sem Previsto: será usado o da última publicação");
  if (!usados.has("eps")) avisos.push("Sem Project_EPS: a data de corte sai do nome do projeto");
  $("#fMsg").textContent = FX.arquivos.length ? avisos.join(" · ") : "";
  $("#fProcessar").disabled = falta.length > 0;
}

async function processar() {
  const b = $("#fProcessar"); b.disabled = true; $("#fMsg").textContent = "Processando…";
  await new Promise((ok) => setTimeout(ok, 30));
  try {
    const arqs = {};
    for (const a of FX.arquivos) if (a.tipo && !arqs[a.tipo]) arqs[a.tipo] = a.texto;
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
  const c = FX.cron, r = FX.retrato, k = r.kpis;
  const tam = (x) => nf(0).format(JSON.stringify(x).length / 1024) + " KB";
  const ja = ST.indice?.semanas?.[r.corte], ult = ST.indice?.ultimo;
  const avisos = [...c.avisos];
  if (ja) avisos.push(`Já existe a semana com corte em ${fBR(r.corte)}: ela será substituída.`);
  if (ult && r.corte < ult) avisos.push(`O corte (${fBR(r.corte)}) é anterior à última publicação (${fBR(ult)}): o cronograma vigente passará a ser este, mais antigo.`);
  $("#fResumo").innerHTML = `
    <div class="grid kpis">
      <div class="card kpi"><span class="l">Projeto</span><span class="v peq">${esc(c.projeto.nome)}</span><span class="l">${esc(c.projeto.id)}</span></div>
      <div class="card kpi"><span class="l">Data de corte</span><span class="v">${fBR(r.corte)}</span><span class="l">semana de referência S${r.semana} · fonte: ${esc(c.projeto.origemCorte)}</span></div>
      <div class="card kpi"><span class="l">LB acumulada</span><span class="v">${fP(k.lbAcum)}</span><span class="l">${esc(c.projeto.baseline || "")}</span></div>
      <div class="card kpi"><span class="l">Realizado acumulado</span><span class="v">${fP(k.realAcum)}</span><span class="l">desvio ${fPP(k.desvAcum)} · SPI ${nf(2).format(k.spi)}</span></div>
      <div class="card kpi"><span class="l">Conteúdo</span><span class="v peq">${nf(0).format(c.ativ.length)} atividades</span><span class="l">${c.recursos.length} recursos · previsto do ${esc(c.prevDe)}</span></div>
      <div class="card kpi"><span class="l">Espaço no banco</span><span class="v peq">${tam({ a: c.ativ, q: c.q, e: c.eap })}</span><span class="l">cronograma (substitui o anterior) + retrato ${tam(r)}</span></div>
    </div>
    ${avisos.length ? `<div class="info aviso">${avisos.map(esc).join("<br>")}</div>` : ""}`;
  $("#fPrevia").hidden = false;
  $("#fProg").textContent = "";
  $("#fPublicar").disabled = false;
}

async function publicar() {
  const b = $("#fPublicar"); b.disabled = true;
  try {
    const arquivos = FX.arquivos.filter((a) => a.tipo).map((a) => ({ nome: a.nome, tipo: a.tipo, tam: a.tam, modificado: new Date(a.data).toISOString() }));
    await ST.G.publicarSemana({ cron: FX.cron, retrato: FX.retrato, arquivos }, (m) => ($("#fProg").textContent = m));
    ST.cache.set(FX.retrato.corte, FX.retrato);
    ST.indice = await ST.G.lerIndice();
    preencherSemanas();
    await carregarSemana(FX.retrato.corte);
    $("#fProg").innerHTML = `<span class="ok">Semana S${FX.retrato.semana} publicada.</span> <a href="#" id="verPainel">Ver no painel</a>`;
    $("#verPainel").onclick = (e) => { e.preventDefault(); abrirAba("painel"); };
  } catch (e) {
    console.error(e); $("#fProg").innerHTML = `<span class="erro">Falhou: ${esc(e.code === "permission-denied" ? "sem permissão (as regras do Firestore com a coleção gerencial já foram publicadas?)" : e.message || e)}</span>`;
    b.disabled = false;
  }
}
