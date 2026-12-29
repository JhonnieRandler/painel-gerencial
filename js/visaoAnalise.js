/* Aba "Análise do cronograma": o XER é lido e calculado num Web Worker (js/analise.js) e não sai do navegador.
   No Firebase ficam só os indicadores (documento analises/<data date>) e as premissas do Monte Carlo (analises/config). */
import { $, esc, nf, fP, fBR } from "./util.js";
import { colunas } from "./graficos.js";
import { CONFIG_PADRAO, DESCR_DCMA } from "./analise.js";
import { baixarAnalise, selo } from "./relatorioAnalise.js";

let C = null, W = null, atual = null, cfg = null, mostrado = null;   // contexto do app, worker, resultado calculado, premissas, resultado na tela
const fD = (iso) => (iso ? fBR(iso) : "—");
const dias = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);

/** ctx: { G, indice(), lerDoc(col, id), recarregar() } */
export async function abrirAnalise(ctx) {
  C = ctx;
  if (!$("#anXer").dataset.ligado) ligar();
  const idx = C.indice()?.analises || {};
  cfg ||= idx.config ? await C.lerDoc("analises", "config") : structuredClone(CONFIG_PADRAO);
  historico(idx);
  if (!document.body.dataset.edita) status("Última análise salva pelo administrador. Só consulta: o envio do XER e a simulação ficam com o administrador.");
  if (!atual) {   // sem XER carregado: mostra a última análise salva
    const ult = Object.keys(idx).filter((k) => k !== "config").sort().pop();
    if (ult) desenhar(await C.lerDoc("analises", ult), true); else $("#anConteudo").hidden = true;
    if (!ult && !document.body.dataset.edita) status("Nenhuma análise salva ainda.");
  }
}

function ligar() {
  $("#anXer").dataset.ligado = 1;
  $("#anRodar").onclick = analisar;
  $("#anRelBtn").onclick = () => mostrado && baixarAnalise(mostrado, cfg);
  $("#anSalvar").onclick = salvar;
  $("#anSimular").onclick = () => { try { lerPremissas(); } catch { return; } simular(); };
  $("#anCfgSalvar").onclick = salvarPremissas;
  $("#anCfgPadrao").onclick = () => { cfg = structuredClone(CONFIG_PADRAO); premissas(atual?.risco?.premissas); };
  const acel = () => { $("#anAcelPct").textContent = $("#anAcelK").value + "%"; W?.postMessage({ tipo: "acelerar", cat: $("#anAcelCat").value, padrao: cfg.categoria_padrao, k: 1 - $("#anAcelK").value / 100 }); };
  $("#anAcelK").oninput = acel; $("#anAcelCat").onchange = acel;
}

function status(txt, erro = false) { $("#anStatus").textContent = txt; $("#anStatus").className = erro ? "neg" : "muted"; }

async function analisar() {
  const xer = $("#anXer").files[0], bl = $("#anBl").files[0];
  if (!xer) return status("Escolha o XER do cronograma.", true);
  W?.terminate(); $("#anRelBtn").disabled = false;
  W = new Worker(new URL("./analise.js" + new URL(import.meta.url).search, import.meta.url), { type: "module" });
  W.onmessage = ({ data: m }) => {
    if (m.tipo === "progresso") status(`${m.etapa}${m.p ? ` · ${Math.round(m.p * 100)}%` : "…"}`);
    if (m.tipo === "erro" || m.tipo === "fim") $("#anRelBtn").disabled = false;      // o relatório espera a simulação
    if (m.tipo === "erro") status("Erro: " + m.msg, true);
    if (m.tipo === "parcial") {
      atual = { ...m.resultado, arquivo: xer.name, arquivoBl: bl?.name || null, risco: null };
      desenhar(atual, false);
      if (atual.verificacao.ok < 0.99) status("O motor não reproduz as datas do P6 (menos de 99% das atividades a até 1 dia): o risco não foi calculado.", true);
      else simular();
    }
    if (m.tipo === "fim") { atual.risco = m.risco; desenhar(atual, false); status(document.body.dataset.edita ? "Análise concluída. Nada foi gravado: use Salvar indicadores." : "Análise concluída."); $("#anSalvar").hidden = false; }
    if (m.tipo === "acelerado") $("#anAcelRes").innerHTML = `término <b>${fD(m.data)}</b>` + (atual?.info.prazo ? ` · ${dias(m.data, atual.info.prazo) > 0 ? `<span class="neg">${dias(m.data, atual.info.prazo)} dias após o prazo</span>` : "dentro do prazo"}` : "");
  };
  W.onerror = (e) => { $("#anRelBtn").disabled = false; status("Erro no cálculo: " + e.message, true); };
  $("#anSalvar").hidden = true; status("Lendo os arquivos…");
  W.postMessage({ tipo: "analisar", xer: await xer.arrayBuffer(), bl: bl ? await bl.arrayBuffer() : null, cfg });
}
function simular() { $("#anSalvar").hidden = $("#anRelBtn").disabled = true; W.postMessage({ tipo: "simular", cfg }); }

/* ------------------------------------------------------------------ desenho */
function desenhar(r, salvo) {
  $("#anConteudo").hidden = false; mostrado = r; $("#anRelBtn").hidden = false;
  const i = r.info, v = r.verificacao;
  $("#anNota").innerHTML = selo(r.dcma.res);
  $("#anInfo").innerHTML = `${salvo ? "<b>Última análise salva</b> · " : ""}data date <b>${fD(i.dd)}</b> · ${nf(0).format(i.atividades)} atividades · ${nf(0).format(i.vinculos)} vínculos`
    + (i.prazo ? ` · prazo contratual <b>${fD(i.prazo)}</b>` : "") + (i.baseline ? " · com linha de base" : " · sem linha de base (pontos 11 e 14 não calculados)")
    + (salvo ? `<br><span class="muted">Carregue o XER para ver as listas de atividades e simular de novo.</span>` : "");
  // DCMA
  $("#anDcmaRes").textContent = `${r.dcma.res.filter((x) => x.passa).length} de ${r.dcma.res.length} passam`;
  $("#anDcma").innerHTML = r.dcma.res.map((x) => {
    const val = x.n === 4 && x.pct != null ? fP(1 - x.pct, 1) + " FS" : x.pct != null ? fP(x.pct, 1) : nf(x.n === 12 ? 0 : 3).format(x.falhas ?? 0);
    return `<button class="card kpi dc ${x.passa ? "pos" : "neg"}" data-n="${x.n}" ${r.dcma.listas?.[x.n] ? "" : "disabled"} title="${esc(DESCR_DCMA[x.n] ?? x.obs)}">
      <span class="l">${x.n}. ${x.nome}</span><span class="v">${x.n === 12 ? (x.passa ? "Contínuo" : "Quebrado") : val}</span>
      <span class="l">${x.passa ? "✓ Passa" : "✕ Não passa"} · limite ${esc(x.lim)}${x.pct != null ? ` · ${nf(0).format(x.falhas)}${x.n === 4 ? " não FS" : ""} de ${nf(0).format(x.base)}` : ""}</span></button>`;
  }).join("");
  $("#anDcma").onclick = (e) => { const b = e.target.closest("[data-n]"); if (b && !b.disabled) lista(r, +b.dataset.n); };
  $("#anLista").hidden = true;
  $("#anVerif").innerHTML = `Motor do caminho crítico: término <b>${fD(v.fimMotor)}</b> (P6: ${fD(v.fimP6)}) · <b>${fP(v.ok, 2)}</b> das ${nf(0).format(v.abertas)} atividades em aberto a até 1 dia do P6 · maior diferença ${nf(1).format(v.max)} dia(s)`
    + (v.ignoradas ? ` · ${v.ignoradas} LOE/WBS/resource dependent fora do cálculo` : "");
  // risco
  const k = r.risco; $("#anRisco").hidden = !k; if (!k) return;
  if (k.semFrente?.length) $("#anVerif").innerHTML += `<br><b class="neg">Confira antes de usar o P80:</b> a EAP não tem ${k.semFrente.map(esc).join("; ")}. Se a frente mudou de nome, ela entrou sem variação e o risco sai menor que o real.`;
  const prazo = k.prazo, cor = (d) => (prazo && d > prazo ? "neg" : "pos");
  $("#anKpis").innerHTML = [
    prazo && kpi("Prazo contratual", fD(prazo), "Must Finish By do P6"),
    kpi("Término do P6", fD(k.det), `${fP(k.probDet, 0)} de chance de terminar até lá`, cor(k.det)),
    kpi("P50", fD(k.P[50]), "metade dos cenários termina até aqui", cor(k.P[50])),
    kpi("P80", fD(k.P[80]), prazo ? `${k.diasP80 > 0 ? "+" : ""}${k.diasP80} dias em relação ao prazo` : "80% de confiança", cor(k.P[80])),
    prazo && kpi("Chance de cumprir o prazo", fP(k.probPrazo, 0), `${nf(0).format(k.N)} cenários`, k.probPrazo >= 0.8 ? "pos" : "neg"),
  ].filter(Boolean).join("");
  const dist = k.distribuicao, acum = []; dist.reduce((s, [, q]) => (acum.push(s + q), s + q), 0);
  colunas($("#anDist"), { cats: dist.map(([d], j) => ({ rot: j % Math.ceil(dist.length / 8) ? "" : d.slice(8, 10) + "/" + d.slice(5, 7), dica: `Semana até ${fD(d)} · ${fP(acum[j] / k.N, 0)} acumulado` })),
    series: [{ nome: "Cenários", cor: "#1e3a6e", vals: dist.map(([, q]) => q) }], fmtY: (x) => nf(0).format(x) });
  const max = Math.max(1, ...k.sens.map((s) => s.dias));
  $("#anSens").innerHTML = k.sens.map((s) => `<div class="sens"><span title="${s.n} atividades em aberto">${esc(s.cat)}</span>
    <i style="width:${(Math.max(0, s.dias) / max) * 100}%"></i><b>${nf(1).format(s.dias)} d</b></div>`).join("") || `<p class="muted">Nenhuma frente com variação.</p>`;
  $("#anAcel").innerHTML = `<thead><tr><th>Durações restantes</th><th>Só ${esc(cfg?.categoria_aceleracao || "")}</th><th>Todas as frentes</th></tr></thead><tbody>`
    + k.acel.map((a) => `<tr><td>${Math.round((1 - a.k) * 100)}% mais rápidas</td><td class="${cor(a.so)}">${fD(a.so)}</td><td class="${cor(a.todas)}">${fD(a.todas)}</td></tr>`).join("") + "</tbody>";
  $("#anAcelBox").hidden = salvo;
  if (!salvo) {
    $("#anAcelCat").innerHTML = `<option value="*">Todas as frentes (menos as fixas)</option>` + k.premissas.filter((p) => p.n && p.faixa[0] !== p.faixa[2]).map((p) => `<option>${esc(p.cat)}</option>`).join("");
    $("#anAcelK").value = 10; $("#anAcelK").oninput();
  }
  $("#anCrit").innerHTML = `<thead><tr><th>Atividade</th><th>Frente</th><th class="num">Criticidade</th><th>Término P6</th><th>P50</th><th>P80</th></tr></thead><tbody>`
    + k.criticidade.slice(0, 30).map((a) => `<tr><td><b>${esc(a.id)}</b> ${esc(a.nome)}<div class="muted">${esc(a.eap)}</div></td><td>${esc(a.cat)}</td><td class="num">${fP(a.ic, 0)}</td><td>${fD(a.p6)}</td><td>${fD(a.p50)}</td><td>${fD(a.p80)}</td></tr>`).join("") + "</tbody>";
  $("#anCritN").textContent = `${k.criticidade.length} atividades no caminho crítico em pelo menos 5% dos cenários` + (k.criticidade.length > 30 ? " (30 primeiras)" : "");
  $("#anMarcos").innerHTML = `<thead><tr><th>Marco</th><th>Data P6</th><th>P50</th><th>P80</th><th class="num">P80 − P6</th></tr></thead><tbody>`
    + k.marcos.map((a) => `<tr><td><b>${esc(a.id)}</b> ${esc(a.nome)}</td><td>${fD(a.p6)}</td><td>${fD(a.p50)}</td><td>${fD(a.p80)}</td><td class="num ${a.dias > 0 ? "neg" : ""}">${a.dias > 0 ? "+" : ""}${a.dias} d</td></tr>`).join("") + "</tbody>";
  premissas(k.premissas, salvo);
}
const kpi = (l, v, sub, cls = "") => `<div class="card kpi ${cls}"><span class="l">${l}</span><span class="v">${v}</span><span class="l">${sub}</span></div>`;

function lista(r, n) {
  const L = r.dcma.listas[n] || [], x = r.dcma.res.find((y) => y.n === n), cols = L.length ? Object.keys(L[0]) : [];
  const NOMES = { id: "Activity ID", nome: "Nome", eap: "EAP", status: "Status", falta: "Falta", pred: "Predecessora", suc: "Sucessora", tipo: "Tipo", lagH: "Lag (h)", lagD: "Lag (dias)",
    restricao: "Restrição", data: "Data", folga: "Folga (dias)", termino: "Término previsto", duracao: "Duração (dias)", problema: "Problema", fimLB: "Término LB",
    fimReal: "Término real", situacao: "Situação", inicio: "Início previsto" };
  const cel = (v) => (typeof v === "string" && /^\d{4}-\d\d-\d\d/.test(v) ? fD(v.slice(0, 10)) : typeof v === "number" ? nf(1).format(v) : esc(v ?? ""));
  $("#anListaTit").textContent = `${n}. ${x.nome} · ${nf(0).format(L.length)} ${L.length === 1 ? "item" : "itens"}`;
  $("#anListaObs").textContent = DESCR_DCMA[x.n] ?? x.obs;
  $("#anListaTab").innerHTML = `<thead><tr>${cols.map((c) => `<th>${NOMES[c] || c}</th>`).join("")}</tr></thead><tbody>`
    + L.slice(0, 500).map((l) => `<tr>${cols.map((c) => `<td>${cel(l[c])}</td>`).join("")}</tr>`).join("") + "</tbody>"
    + (L.length > 500 ? `<caption class="muted">Mostrando 500 de ${nf(0).format(L.length)}.</caption>` : "");
  $("#anLista").hidden = false; $("#anLista").scrollIntoView({ behavior: "smooth", block: "start" });
}

/* ------------------------------------------------------------------ premissas do Monte Carlo */
function premissas(lst, salvo) {
  const n = Object.fromEntries((lst || []).map((p) => [p.cat, p.n]));
  $("#anCfg").innerHTML = `<thead><tr><th>Frente (categoria)</th><th class="num">Atividades em aberto</th><th class="num">Mínimo</th><th class="num">Mais provável</th><th class="num">Máximo</th></tr></thead><tbody>`
    + Object.entries(cfg.faixas).map(([c, f]) => `<tr data-c="${esc(c)}"><td>${esc(c)}</td><td class="num">${n[c] ?? "—"}</td>${f.map((x) => `<td class="num"><input type="number" step="1" min="0" value="${Math.round(x * 100)}"${document.body.dataset.edita ? "" : " disabled"}>%</td>`).join("")}</tr>`).join("") + "</tbody>";
  $("#anCen").value = cfg.cenarios; $("#anRho").value = Math.round(cfg.correlacao_categoria * 100);
  $("#anSimular").disabled = salvo || !W;
}
function lerPremissas() {
  for (const tr of $("#anCfg").querySelectorAll("tr[data-c]")) {
    const f = [...tr.querySelectorAll("input")].map((i) => +i.value / 100);
    if (!(f[0] <= f[1] && f[1] <= f[2])) throw status(`${tr.dataset.c}: use mínimo ≤ mais provável ≤ máximo.`, true);
    cfg.faixas[tr.dataset.c] = f;
  }
  cfg.cenarios = Math.min(10000, Math.max(100, +$("#anCen").value || 2000)); cfg.correlacao_categoria = Math.min(1, Math.max(0, +$("#anRho").value / 100));
}
async function salvarPremissas() {
  try { lerPremissas(); } catch { return; }
  await C.G.publicarDocumento("analises", "config", cfg, { chave: "analises", sub: "config", resumo: { cenarios: cfg.cenarios, categorias: Object.keys(cfg.faixas).length } });
  await C.recarregar(); $("#anCfgMsg").textContent = "Premissas salvas.";
}

/* ------------------------------------------------------------------ gravação e histórico */
async function salvar() {
  const r = atual, k = r.risco, dd = r.info.dd;
  const doc = { versao: 1, info: r.info, verificacao: { ...r.verificacao, piores: r.verificacao.piores.slice(0, 5) }, dcma: { res: r.dcma.res },
    risco: k && { ...k, criticidade: k.criticidade.slice(0, 30) } };
  const resumo = { dd, dcmaPassa: r.dcma.res.filter((x) => x.passa).length, dcmaTotal: r.dcma.res.length, det: k?.det ?? null,
    p50: k?.P[50] ?? null, p80: k?.P[80] ?? null, prazo: k?.prazo ?? null, chance: k?.probPrazo ?? null };
  $("#anSalvar").disabled = true;
  try {
    await C.G.publicarDocumento("analises", dd, doc, { chave: "analises", sub: dd, resumo }, { nome: r.arquivo, tipo: "xer", tam: null, modificado: null });
    await C.recarregar(); historico(C.indice()?.analises || {}); status(`Indicadores da data date ${fD(dd)} salvos.`); $("#anSalvar").hidden = true;
  } catch (e) { status("Não foi possível salvar: " + e.message, true); }
  $("#anSalvar").disabled = false;
}
function historico(idx) {
  const L = Object.entries(idx).filter(([k]) => k !== "config").sort((a, b) => b[0].localeCompare(a[0]));
  $("#anHist").innerHTML = L.length ? `<thead><tr><th>Data date</th><th class="num">Nota DCMA</th><th>Término P6</th><th>P50</th><th>P80</th><th class="num">Chance de cumprir o prazo</th></tr></thead><tbody>`
    + L.map(([, x]) => `<tr><td>${fD(x.dd)}</td><td class="num"><b>${nf(1).format((x.dcmaPassa / x.dcmaTotal) * 10)}</b> <span class="muted">(${x.dcmaPassa} de ${x.dcmaTotal})</span></td><td>${fD(x.det)}</td><td>${fD(x.p50)}</td><td>${fD(x.p80)}</td><td class="num">${x.chance == null ? "—" : fP(x.chance, 0)}</td></tr>`).join("") + "</tbody>"
    : `<tbody><tr><td class="muted">Nenhuma análise salva ainda.</td></tr></tbody>`;
}
