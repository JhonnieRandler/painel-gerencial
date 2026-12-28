/* Relatório da análise do cronograma: duas folhas A3 deitadas (mesmo estilo do relatório gerencial), com uma
   leitura em texto dos resultados para quem vai discutir o cronograma. Sai pela impressão do navegador
   ("Salvar como PDF"). Funciona com a análise da tela (XER carregado) ou com a última salva (sem as listas do DCMA).
   Sem nomes de arquivo, como o relatório gerencial. */
import { $, esc, nf, fP, fBR } from "./util.js";
import { colunas } from "./graficos.js";
import { DESCR_DCMA } from "./analise.js";

const fD = (iso) => (iso ? fBR(iso) : "—");
const dias = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
const bloco = (cls, titulo, corpo, extra = "") => `<section class="rl-bloco ${cls}"><h3>${titulo}${extra ? ` <span>${extra}</span>` : ""}</h3><div class="rl-corpo">${corpo}</div></section>`;
const kpi = (l, v, sub, cls = "") => `<div class="card kpi ${cls}"><span class="l">${l}</span><span class="v">${v}</span><span class="l">${sub}</span></div>`;
/** Nota do cronograma: pontos do DCMA que passam, em 0 a 10, e a cor do selo (≥ 8 bom, ≥ 6 atenção, abaixo crítico). */
export const notaDcma = (res) => { const n = (res.filter((x) => x.passa).length / res.length) * 10; return { n, txt: nf(1).format(n), cls: n >= 8 ? "bom" : n >= 6 ? "atencao" : "critico" }; };
const valDcma = (x) => (x.n === 12 ? (x.passa ? "Contínuo" : "Quebrado") : x.n === 4 && x.pct != null ? fP(1 - x.pct, 1) + " FS" : x.pct != null ? fP(x.pct, 1) : nf(3).format(x.falhas ?? 0));

export const selo = (res) => { const t = notaDcma(res); return `<span class="nota-dcma ${t.cls}" title="Pontos do DCMA que passam, em nota de 0 a 10"><small>Nota DCMA</small><b>${t.txt}</b><small>${res.filter((x) => x.passa).length} de ${res.length}</small></span>`; };
function cabecalho(r, folha) {
  return `<header class="rl-cab">
    <div class="rl-marca"><img src="img/logo-csd.png?v=3" alt="Consórcio Santa Dulce"><div><b>ANÁLISE DO CRONOGRAMA</b></div></div>
    <div class="rl-rec"><span>Data date</span><b>${fD(r.info.dd)}</b></div>
    <div class="rl-sem an-cab-nota">${selo(r.dcma.res)}<div><b>${nf(0).format(r.info.atividades)} atividades · ${nf(0).format(r.info.vinculos)} vínculos</b><span>folha ${folha}/2</span></div></div>
  </header>`;
}

/** Conclusões em texto, na ordem em que um gerente pergunta: prazo, risco, onde agir, qualidade do cronograma. */
export function leitura(r) {
  const k = r.risco, v = r.verificacao, res = r.dcma.res, L = [];
  if (k) {
    if (k.prazo) { const d = dias(k.det, k.prazo); L.push(`O término do P6 (<b>${fD(k.det)}</b>) fica <b>${Math.abs(d)} dias ${d > 0 ? "depois" : "antes"} do prazo contratual</b> (${fD(k.prazo)}).`); }
    L.push(`Em ${nf(0).format(k.N)} cenários de duração, metade termina até <b>${fD(k.P[50])}</b> (P50) e 80% até <b>${fD(k.P[80])}</b> (P80)`
      + (k.prazo ? `; a chance de cumprir o prazo é de <b>${fP(k.probPrazo, 0)}</b>.` : "."));
    L.push(`A data do P6 tem ${fP(k.probDet, 0)} de chance de ser cumprida` + (k.probDet < 0.5 ? ": com as durações restantes variando como nas premissas, ela é otimista." : "."));
    const top = k.sens.filter((s) => s.dias > 0).slice(0, 3);
    if (top.length) L.push(`As frentes que mais mexem no término são ${top.map((s) => `<b>${esc(s.cat)}</b> (${nf(1).format(s.dias)} dias)`).join(", ")}: é nelas que a gestão tem mais efeito.`);
    if (k.prazo && k.det > k.prazo && k.acel?.length) {
      const a = k.acel.find((x) => x.todas <= k.prazo), u = k.acel.at(-1);
      L.push(a ? `Para voltar ao prazo, as durações restantes de todas as frentes precisariam ficar cerca de <b>${Math.round((1 - a.k) * 100)}% mais rápidas</b> (término ${fD(a.todas)}).`
        : `Nem com todas as frentes ${Math.round((1 - u.k) * 100)}% mais rápidas o prazo é recuperado (término ${fD(u.todas)}).`);
    }
    const atras = k.marcos.filter((m) => m.dias > 0);
    if (atras.length) { const p = atras.reduce((a, b) => (b.dias > a.dias ? b : a)); L.push(`${atras.length} de ${k.marcos.length} marcos em aberto têm P80 depois da data do P6; o maior risco é <b>${esc(p.nome)}</b> (+${p.dias} dias).`); }
  } else L.push("O risco não foi calculado: o motor não reproduziu as datas do P6 com a precisão mínima (99% das atividades a até 1 dia).");
  const falha = res.filter((x) => !x.passa);
  L.push(`Qualidade do cronograma (DCMA): nota <b>${notaDcma(res).txt}</b>, com ${res.length - falha.length} de ${res.length} pontos passando.` + (falha.length ? ` Não passam: ${falha.map((x) => `${x.n}. ${esc(x.nome)}`).join("; ")}.` : ""));
  L.push(`O motor de cálculo reproduz o P6 em ${fP(v.ok, 1)} das atividades em aberto (término ${fD(v.fimMotor)}; P6 ${fD(v.fimP6)})`
    + (v.ok >= 0.99 ? ", o que sustenta os números da simulação." : ": os números da simulação devem ser lidos com cautela."));
  return L;
}

const KEY = { 1: ["falta", "Falta"], 3: ["lagD", "Lag (d)"], 4: ["tipo", "Tipo"], 6: ["folga", "Folga (d)"], 7: ["folga", "Folga (d)"], 8: ["duracao", "Duração (d)"], 11: ["fimLB", "Término LB"], 12: ["folga", "Folga (d)"] };
const ORD = { 6: (a, b) => b.folga - a.folga, 7: (a, b) => a.folga - b.folga, 8: (a, b) => b.duracao - a.duracao };
function amostras(r, porPonto) {
  const L = r.dcma.listas;
  const cel = (v) => (typeof v === "string" && /^\d{4}-\d\d-\d\d/.test(v) ? fD(v.slice(0, 10)) : typeof v === "number" ? nf(1).format(v) : esc(v ?? ""));
  const h = r.dcma.res.filter((x) => !x.passa && L[x.n]?.length).map((x) => {
    const itens = [...L[x.n]].sort(ORD[x.n] || (() => 0)).slice(0, porPonto), [c, nome] = KEY[x.n] || [];
    return `<div class="an-am"><h4>${x.n}. ${esc(x.nome)} <span>${nf(0).format(L[x.n].length)} itens${L[x.n].length > porPonto ? ` · ${porPonto} primeiros` : ""}</span></h4>
      <table class="rl-tab"><tbody>${itens.map((l) => `<tr><td><b>${esc(l.id ?? `${l.pred} → ${l.suc}`)}</b></td><td class="quebra">${esc(l.nome ?? "")}</td>${c ? `<td class="num" title="${nome}">${cel(l[c])}</td>` : ""}</tr>`).join("")}</tbody></table></div>`;
  }).join("");
  return h || `<p class="muted">Nenhum ponto que falha tem lista de atividades.</p>`;
}

export function montarRelatorioAnalise(r, cfg) {
  const k = r.risco, res = r.dcma.res, passa = res.filter((x) => x.passa).length;
  const cor = (d) => (k?.prazo && d > k.prazo ? "neg" : "pos");
  const kpis = `<div class="rl-kpis seis">${[
    k?.prazo && kpi("Prazo contratual", fD(k.prazo), "Must Finish By do P6"),
    k && kpi("Término do P6", fD(k.det), `${fP(k.probDet, 0)} de chance`, cor(k.det)),
    k && kpi("P50", fD(k.P[50]), "metade dos cenários", cor(k.P[50])),
    k && kpi("P80", fD(k.P[80]), k.prazo ? `${k.diasP80 > 0 ? "+" : ""}${k.diasP80} dias em relação ao prazo` : "80% de confiança", cor(k.P[80])),
    k?.prazo && kpi("Chance de cumprir o prazo", fP(k.probPrazo, 0), `${nf(0).format(k.N)} cenários`, k.probPrazo >= 0.8 ? "pos" : "neg"),
    kpi("Nota DCMA", notaDcma(res).txt, `${passa} de ${res.length} pontos passam`, notaDcma(res).n >= 8 ? "pos" : "neg"),
  ].filter(Boolean).join("")}</div>`;

  const dcma = `<table class="rl-tab"><thead><tr><th>Ponto</th><th class="num">Resultado</th><th>Limite</th><th class="c">Situação</th><th>O que mede / observação</th></tr></thead><tbody>`
    + res.map((x) => `<tr><td><b>${x.n}.</b> ${esc(x.nome)}</td><td class="num">${valDcma(x)}</td><td>${esc(x.lim)}</td>
      <td class="c ${x.passa ? "pos" : "neg"}">${x.passa ? "✓ passa" : "✕ não passa"}</td><td class="quebra">${esc(DESCR_DCMA[x.n] ?? x.obs)}</td></tr>`).join("") + "</tbody></table>";

  const sens = k ? (() => { const max = Math.max(1, ...k.sens.map((s) => s.dias)); return k.sens.map((s) => `<div class="sens"><span>${esc(s.cat)}</span><i style="width:${(Math.max(0, s.dias) / max) * 100}%"></i><b>${nf(1).format(s.dias)} d</b></div>`).join(""); })() : "";
  const acel = k ? `<table class="rl-tab"><thead><tr><th>Durações restantes</th><th>Só ${esc(cfg?.categoria_aceleracao || "")}</th><th>Todas as frentes</th></tr></thead><tbody>`
    + k.acel.map((a) => `<tr><td>${Math.round((1 - a.k) * 100)}% mais rápidas</td><td class="${cor(a.so)}">${fD(a.so)}</td><td class="${cor(a.todas)}">${fD(a.todas)}</td></tr>`).join("") + "</tbody></table>" : "";

  const folha1 = `<div class="folha">${cabecalho(r, 1)}<div class="rl-grade ga1">
    <div class="an-kp">${kpis}</div>
    ${bloco("an-le", "Leitura da análise", `<ul class="an-leit">${leitura(r).map((t) => `<li>${t}</li>`).join("")}</ul>`)}
    ${bloco("an-dc", "Qualidade do cronograma (DCMA 14 pontos)", dcma, `${passa} de ${res.length} passam`)}
    ${k ? bloco("an-di", "Término nos cenários", `<div class="rl-graf" id="anRelDist"></div>`, "cenários por semana de término") : ""}
    ${k ? bloco("an-se", "Frentes que mais pesam no término", sens, "término médio nos 10% piores sorteios menos nos 10% melhores") : ""}
    ${k ? bloco("an-ac", "Aceleração", acel, "término com as durações restantes mais rápidas") : ""}
  </div></div>`;

  let folha2 = "";
  if (k) {
    const principais = (m) => (/principais marcos/i.test(m.eap || "") ? 0 : 1);
    const marcos = [...k.marcos].sort((a, b) => principais(a) - principais(b) || b.dias - a.dias).slice(0, 16);
    const crit = k.criticidade.slice(0, 18);
    const comListas = !!r.dcma.listas;   // a análise salva guarda só os indicadores: sem o bloco "Onde o DCMA falha"
    folha2 = `<div class="folha">${cabecalho(r, 2)}<div class="rl-grade ga2${comListas ? "" : " sem-fa"}">
      ${bloco("an-cr", "Atividades mais críticas", `<table class="rl-tab"><thead><tr><th>Atividade</th><th>Frente</th><th class="num">Criticidade</th><th>Término P6</th><th>P50</th><th>P80</th></tr></thead><tbody>`
        + crit.map((a) => `<tr><td class="quebra"><b>${esc(a.id)}</b> ${esc(a.nome)}</td><td>${esc(a.cat)}</td><td class="num">${fP(a.ic, 0)}</td><td>${fD(a.p6)}</td><td>${fD(a.p50)}</td><td>${fD(a.p80)}</td></tr>`).join("") + "</tbody></table>",
        `no caminho crítico em % dos cenários · ${crit.length} de ${k.criticidade.length}`)}
      ${bloco("an-ma", "Marcos em aberto", `<table class="rl-tab"><thead><tr><th>Marco</th><th>Data P6</th><th>P50</th><th>P80</th><th class="num">P80 − P6</th></tr></thead><tbody>`
        + marcos.map((a) => `<tr><td class="quebra"><b>${esc(a.id)}</b> ${esc(a.nome)}</td><td>${fD(a.p6)}</td><td>${fD(a.p50)}</td><td>${fD(a.p80)}</td><td class="num ${a.dias > 0 ? "neg" : ""}">${a.dias > 0 ? "+" : ""}${a.dias} d</td></tr>`).join("") + "</tbody></table>",
        `principais marcos de contrato primeiro · ${marcos.length} de ${k.marcos.length}`)}
      ${comListas ? bloco("an-fa", "Onde o DCMA falha", `<div class="an-ams">${amostras(r, 6)}</div>`, "exemplos de cada ponto que não passa") : ""}
      ${bloco("an-pr", "Premissas da simulação", `<table class="rl-tab"><thead><tr><th>Frente</th><th class="num">Em aberto</th><th class="num">Mínimo</th><th class="num">Mais provável</th><th class="num">Máximo</th></tr></thead><tbody>`
        + k.premissas.map((p) => `<tr><td>${esc(p.cat)}</td><td class="num">${p.n ?? "—"}</td>${p.faixa.map((f) => `<td class="num">${Math.round(f * 100)}%</td>`).join("")}</tr>`).join("") + "</tbody></table>"
        + `<p class="muted">Durações restantes sorteadas numa distribuição triangular (percentual da duração do P6). ${nf(0).format(k.N)} cenários${cfg ? `, correlação de ${Math.round(cfg.correlacao_categoria * 100)}% dentro de cada frente` : ""}.</p>`)}
    </div></div>`;
  }
  $("#anRel").innerHTML = folha1.replace("folha 1/2", k ? "folha 1/2" : "folha 1/1") + folha2;
  if (k) {
    const dist = k.distribuicao, acum = []; dist.reduce((s, [, q]) => (acum.push(s + q), s + q), 0);
    colunas($("#anRelDist"), { cats: dist.map(([d], j) => ({ rot: d.slice(8, 10) + "/" + d.slice(5, 7), dica: `${fP(acum[j] / k.N, 0)} acumulado` })),
      series: [{ nome: "Cenários", cor: "#1e3a6e", vals: dist.map(([, q]) => q) }], fmtY: (x) => nf(0).format(x) });
  }
}

/** Monta as folhas fora da tela e abre a impressão (A3 deitado): escolha "Salvar como PDF". */
export function imprimirAnalise(r, cfg) {
  montarRelatorioAnalise(r, cfg);
  document.documentElement.classList.add("imprimindo-an");
  const fim = () => { document.documentElement.classList.remove("imprimindo-an"); removeEventListener("afterprint", fim); };
  addEventListener("afterprint", fim);
  print();
}
