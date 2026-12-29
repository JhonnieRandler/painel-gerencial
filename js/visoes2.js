/* Painel Gerencial — telas da fase 3.
   Financeiro: boletim de medição (BM) da competência da semana × linha de base financeira do P6 (o recurso
   de peso soma o valor do contrato em R$): curva acumulada (LB, físico realizado valorizado, medido e
   projeção replanejada do CAPEX), valores mensais, CAPEX por pacote e quadro de faturamento.
   Efetivo: apropriação diária × histograma da proposta — MOI e MOD por mês e por função (ou grupo de funções),
   com a classe MOI/MOD definida pelo usuário (js/efetivo.js: modeloEfetivo). */
import { linhas, colunas, legenda } from "./graficos.js";
import { modeloEfetivo } from "./efetivo.js";
import { $, esc, nf, fP, fBR, fMesC, fMi, cardDuplo, aparar } from "./util.js";

const card = (l, v, sub, cls = "") => `<div class="card kpi ${cls}"><span class="l">${l}</span><span class="v">${v}</span><span class="l">${sub}</span></div>`;
const cores = (el = document.documentElement) => { const cs = getComputedStyle(el), v = (k) => cs.getPropertyValue(k).trim();
  return { prev: v("--s-prev"), real: v("--s-real"), tend: v("--s-tend"), fis: v("--muted"), c5: v("--s-5"), c6: v("--s-6"), c7: v("--s-7") }; };
const acum = (a) => { let s = 0; return a.map((v) => (v == null ? null : (s += v))); };
const proxMes = (am, k = 1) => { const d = new Date(Date.UTC(+am.slice(0, 4), +am.slice(5, 7) - 1 + k, 1)); return d.toISOString().slice(0, 7); };
const mesesEntre = (a, b) => { const out = []; for (let m = a; m <= b; m = proxMes(m)) out.push(m); return out; };

/* ======================================================================= financeiro */
/** ctx: { retrato, bm, comp } — bm = a medição mais recente (o quadro dela traz todos os BMs anteriores);
    comp = competência escolhida ("aaaa-mm"); os cartões e o CAPEX mostram a situação naquele BM. */
const ALVO_FIN = { vazio: "fiVazio", conteudo: "fiConteudo", kpis: "fiKpis", legCurva: "fiLegCurva", curva: "fiCurva", legMensal: "fiLegMensal",
  mensal: "fiMensal", capex: "fiCapex", quadro: "fiQuadro", fonte: "fiFonte" };
export function desenharFinanceiro({ retrato, bm, comp: compSel, alvo }) {
  const M = retrato?.mensal;
  // alvo: onde desenhar (o relatório A3 passa os seus; o que faltar não é desenhado)
  const E = alvo ?? Object.fromEntries(Object.entries(ALVO_FIN).map(([k, id]) => [k, $("#" + id)]));
  if (!bm) { if (E.vazio) { E.vazio.hidden = false; E.conteudo.hidden = true; } return; }
  if (E.vazio) { E.vazio.hidden = true; E.conteudo.hidden = false; }
  const I = Object.fromEntries(bm.campos.map((c, i) => [c, i]));
  const compUlt = bm.competencia, comp = compSel && compSel <= compUlt ? compSel : compUlt, C = bm.contrato || retrato?.pesoTotal;
  const doMes = (m) => bm.quadro.find((l) => l[I.comp] === m);
  const ult = doMes(comp) || bm.quadro.at(-1);
  // acumulados até o BM escolhido, das linhas do quadro (a linha 0 é o adiantamento)
  const ateComp = bm.quadro.filter((l) => l[I.comp] <= comp || l[I.n] === 0);
  const somaQ = (k) => ateComp.reduce((s, l) => s + (l[I[k]] || 0), 0);
  const posterior = bm.quadro.find((l) => l[I.comp] > comp && l[I.n] > 0);
  const temP6 = !!M?.meses?.length;
  const somaAte = (serie, ate) => (temP6 ? M.meses.reduce((s, m, i) => s + (m <= ate ? serie[i] : 0), 0) : null);
  const lbAte = somaAte(M?.prev, comp), fisAte = somaAte(M?.real, comp), med = somaQ("servicos");
  const tp = bm.capex.pacotes[0], iProx = bm.capex.meses.findIndex((m) => m > comp);
  const prox = posterior ? { mes: posterior[I.comp], v: posterior[I.servicos], rot: `BM ${posterior[I.n]} medido` }
    : iProx >= 0 ? { mes: bm.capex.meses[iProx], v: tp?.prev[iProx], rot: "projeção do CAPEX replanejado" } : null;
  const pago = somaQ("liquido"), saldoAdiant = somaQ("adiant") + ateComp.reduce((s, l) => s - Math.abs(l[I.descAdiant] || 0), 0);

  if (E.kpis && E.resumo) E.kpis.innerHTML = [
    card(`Previsto acumulado até ${fMesC(comp)}`, temP6 ? fMi(lbAte) : "—", temP6 ? `${fP(lbAte / C)} do contrato` : "publique o P6 da semana"),
    card(`Medido acumulado até ${fMesC(comp)}`, fMi(med), `${fP(med / C)} do contrato`, temP6 && med < lbAte ? "neg" : ""),
    card(`Medido no mês · ${fMesC(comp)}`, fMi(ult?.[I.servicos]), `BM ${ult?.[I.n] ?? bm.numero}`),
  ].join("");
  else if (E.kpis) E.kpis.innerHTML = [
    cardDuplo(`Acumulado até ${fMesC(comp)}`, ["Previsto (LB)", temP6 ? fMi(lbAte) : "—"], ["Medido", fMi(med)],
      temP6 ? `<b class="${med < lbAte ? "neg" : "pos"}">desvio ${med - lbAte >= 0 ? "+" : "−"}${fMi(Math.abs(med - lbAte))}</b> · ${fP(med / C)} do contrato` : "publique o P6 da semana", temP6 && med < lbAte ? "neg" : "pos"),
    card(`BM ${ult?.[I.n] ?? bm.numero} · ${fMesC(comp)}`, fMi(ult?.[I.servicos]), `medição de serviços no mês · ${fP((ult?.[I.servicos] || 0) / C)} do contrato`),
    card(`Próximo BM · ${prox ? fMesC(prox.mes) : ""}`, prox ? fMi(prox.v) : "—", prox ? prox.rot : ""),
    card("Físico realizado (P6)", temP6 ? fMi(fisAte) : "—", temP6 ? `avanço valorizado · ${fisAte - med >= 0 ? "a medir " + fMi(fisAte - med) : "medido acima do físico " + fMi(med - fisAte)}` : ""),
    card("Faturamento direto", fMi(somaQ("fd")), `acumulado · ${fP(somaQ("fd") / C)} do contrato`),
    card("Líquido do BM", fMi(ult?.[I.liquido]), `pago acumulado ${fMi(pago)} (com o adiantamento)`),
    card("Saldo contratual", fMi(C - med), `saldo de adiantamento ${fMi(saldoAdiant)}`),
  ].join("");

  // ---- curva acumulada (R$): eixo mensal do início da LB ao fim da tendência
  const c = cores(E.raiz);
  const ini = [M?.meses?.[0], bm.capex.meses[0], bm.quadro[0]?.[I.comp]].filter(Boolean).sort()[0];
  // último mês com algum valor previsto (o CAPEX traz meses zerados no fim)
  const ultCom = (ks, vs) => ks.filter((k, i) => Math.abs(vs[i] || 0) > 1).at(-1);
  const fim = [M && ultCom(M.meses, M.prev), M && ultCom(M.meses, M.tend), tp && ultCom(bm.capex.meses, tp.prev)].filter(Boolean).sort().at(-1);
  const meses = mesesEntre(ini, fim), n = meses.length;
  const porMes = (ks, vs) => meses.map((m) => { const i = ks.indexOf(m); return i < 0 ? 0 : vs[i] || 0; });
  const mesCorte = retrato?.corte?.slice(0, 7);
  const lb = temP6 ? acum(porMes(M.meses, M.prev)) : null;
  const fis = temP6 ? acum(porMes(M.meses, M.real)).map((v, i) => (meses[i] <= mesCorte ? v : null)) : null;
  const medM = meses.map((m) => (m <= compUlt ? doMes(m)?.[I.servicos] || 0 : null));
  const medA = acum(medM.map((v) => v ?? 0)).map((v, i) => (meses[i] <= compUlt ? v : null));
  const iComp = meses.indexOf(compUlt), iSel = meses.indexOf(comp);
  const proj = meses.map((m, i) => (i < iComp ? null : i === iComp ? medA[i] : null));
  for (let i = iComp + 1; i < n; i++) { const k = bm.capex.meses.indexOf(meses[i]); proj[i] = proj[i - 1] + (k >= 0 && bm.capex.tipos[k] === "replan" ? tp.prev[k] || 0 : 0); }
  const series = (E.resumo ? [
    lb && { nome: "Previsto (LB)", cor: c.prev, vals: aparar(lb, lb.at(-1)) },
    { nome: "Medido (BM)", cor: c.real, vals: aparar(medA, C) },
  ] : [
    lb && { nome: "Previsto (LB)", cor: c.prev, vals: aparar(lb, lb.at(-1)) },
    fis && { nome: "Físico realizado (P6)", cor: c.fis, vals: aparar(fis, lb?.at(-1)), tracejado: true },
    { nome: "Medido (BM)", cor: c.real, vals: aparar(medA, C) },
    { nome: "Projeção", cor: c.tend, vals: aparar(proj, C), tracejado: true },
  ]).filter(Boolean);
  if (E.legCurva) legenda(E.legCurva, series);
  const W = E.curva.clientWidth || 900, passo = Math.max(1, Math.ceil(n / Math.max(4, Math.floor(W / 70))));
  const mi = (v) => "R$ " + nf(v >= 1e8 || v === 0 ? 0 : 1).format(v / 1e6) + " mi";
  linhas(E.curva, { n, series, fmtY: mi, yMax: Math.max(C, ...series.flatMap((s) => s.vals.filter((v) => v != null))),
    ticks: meses.map((m, i) => ({ i, rot: fMesC(m) })).filter((_, i) => i % passo === 0),
    rotX: (i) => `${fMesC(meses[i])}${meses[i] <= compUlt ? "" : " · projeção"}`, margemE: 58, marcaI: iSel, marcaRot: `BM ${ult?.[I.n] ?? bm.numero}`, fimAcima: true });

  if (!E.mensal) return;
  // ---- mensal: 6 meses fechados + 6 à frente
  const j0 = Math.max(0, iSel - 5), j1 = Math.min(n - 1, iSel + 6);
  const cats = [], vLb = [], vMed = [], vProj = [];
  for (let i = j0; i <= j1; i++) {
    cats.push({ rot: fMesC(meses[i]), dica: fMesC(meses[i]) });
    vLb.push(lb ? lb[i] - (i ? lb[i - 1] : 0) : null);
    vMed.push(i <= iComp ? medM[i] : null);
    vProj.push(i > iComp ? proj[i] - proj[i - 1] : null);
  }
  const sM = [lb && { nome: "Previsto (LB)", cor: c.prev, vals: vLb }, { nome: "Medido (BM)", cor: c.real, vals: vMed }, { nome: "Projeção", cor: c.tend, vals: vProj }].filter(Boolean);
  legenda(E.legMensal, sM);
  colunas(E.mensal, { cats, series: sM, fmtY: mi, marcaCat: iSel - j0 });

  // ---- CAPEX por pacote
  const ate = bm.capex.meses.map((m) => m <= comp);
  const soma = (a, f) => a.reduce((s, v, i) => s + (f(i) ? v || 0 : 0), 0);
  const nivel = (p) => (!p.codigo ? 0 : /\.\d{2}$/.test(p.codigo) ? 1 : 2);
  E.capex.innerHTML = `<thead><tr><th>Pacote</th><th class="num">Valor</th><th class="num">Previsto até ${fMesC(comp)}</th><th class="num">Medido até ${fMesC(comp)}</th>
      <th class="num">Desvio</th><th class="num">% medido</th><th class="num">${iProx >= 0 ? fMesC(bm.capex.meses[iProx]) + (bm.capex.meses[iProx] <= compUlt ? " (medido)" : " (proj.)") : "Próximo"}</th><th class="num">Saldo</th></tr></thead><tbody>`
    + bm.capex.pacotes.map((p) => {
      const pr = soma(p.prev, (i) => ate[i]), me = soma(p.real, (i) => ate[i]), d = me - pr, nv = nivel(p);
      return `<tr class="${nv === 0 ? "total" : nv === 1 ? "sub" : ""}"><td><span class="nivel" style="--n:${nv}">${esc(p.nome)}</span></td><td class="num">${fMi(p.total)}</td>
        <td class="num">${fMi(pr)}</td><td class="num">${fMi(me)}</td><td class="num ${d < -1 ? "neg" : ""}">${d >= 0 ? "+" : "−"}${fMi(Math.abs(d)).replace("R$ ", "")}</td>
        <td class="num">${fP(p.total ? me / p.total : null, 1)}</td><td class="num">${iProx >= 0 ? fMi(bm.capex.meses[iProx] <= compUlt ? p.real[iProx] : p.prev[iProx]) : "—"}</td><td class="num">${fMi(p.total - me)}</td></tr>`;
    }).join("") + "</tbody>";

  // ---- quadro de faturamento
  const v = (x) => (x == null ? "—" : nf(2).format(x / 1e6));
  const lin = (l, tot = false) => `<tr class="${tot ? "total" : ""}"><td>${tot ? "Acumulado" : l[I.n] === 0 ? "Adiantamento" : "BM " + l[I.n]}</td><td>${tot ? "" : fMesC(l[I.comp])}</td>
    <td class="num">${v(l[I.servicos])}</td><td class="num">${v(l[I.fd])}</td><td class="num">${v(l[I.bruto])}</td><td class="num">${v(l[I.retencao])}</td>
    <td class="num">${v(l[I.descAdiant])}</td><td class="num">${v((l[I.iss] || 0) + (l[I.inss] || 0))}</td><td class="num">${v(l[I.glosa])}</td><td class="num">${v(l[I.liquido])}</td></tr>`;
  const A = bm.acum ? bm.campos.map((k) => bm.acum[k] ?? null) : null;
  E.quadro.innerHTML = `<thead><tr><th>BM</th><th>Competência</th><th class="num">Medição de serviços</th><th class="num">Fat. direto</th><th class="num">Valor bruto (NF)</th>
    <th class="num">Retenção</th><th class="num">Desc. adiant.</th><th class="num">ISS + INSS</th><th class="num">Glosa</th><th class="num">Líquido</th></tr></thead><tbody>`
    + bm.quadro.map((l) => lin(l).replace("<tr class=\"\"", l[I.comp] === comp && l[I.n] > 0 ? '<tr class="sel"' : "<tr")).join("") + (A ? lin(A, true) : "") + "</tbody>";
  E.fonte.textContent = `BM ${bm.numero} · período ${bm.periodo} · valores em R$ milhões`;
}

/* ======================================================================= efetivo */
/** Meses do horizonte (proposta + apropriação). */
export const mesesEfetivo = (ap, hist) => mesesEntre(
  [hist?.meses[0], (ap.primeiroDia ?? ap.dias[0][0]).slice(0, 7)].filter(Boolean).sort()[0],
  [hist?.meses.at(-1), (ap.ultimo ?? ap.dias.at(-1))[0].slice(0, 7)].filter(Boolean).sort().at(-1));

/** Histogramas MOI e MOD (previsto × contratados no fim do mês) em dois contêineres. */
export function histogramasEfetivo(M, ap, hist, ms, mesSel, conts, cs = cores(), legs = []) {
  const iSel = ms.indexOf(mesSel);
  ["MOI", "MOD"].forEach((tipo, j) => {
    const s = [hist && { nome: "Previsto (proposta)", cor: cs.prev, vals: ms.map((m) => M.prev(m)?.[tipo] ?? null) },
      { nome: "Contratados no fim do mês", cor: cs.real, vals: ms.map((m) => M.real(m)?.[tipo] ?? null) }].filter(Boolean);
    if (legs[j]) legenda(legs[j], s);
    colunas(conts[j], { cats: ms.map((m) => ({ rot: fMesC(m).slice(0, 3), sub: m.slice(2, 4), dica: `${tipo} · ${fMesC(m)}${ap.meses[m] ? ` · contratados em ${fBR(ap.meses[m].dia)}` : ""}` })),
      series: s, fmtY: (v) => nf(0).format(v), marcaCat: iSel });
  });
}

/** ctx: { ap (apropriação), hist (histograma previsto), mes ("aaaa-mm" escolhido), cfg (grupos e classes) } */
export function desenharEfetivo({ ap, hist, mes, cfg }) {
  if (!ap) { $("#efVazio").hidden = false; $("#efConteudo").hidden = true; return; }
  $("#efVazio").hidden = true; $("#efConteudo").hidden = false;
  const nf0 = (v) => nf(0).format(v ?? 0), M = modeloEfetivo(ap, hist, cfg);
  const u = ap.ultimo ?? ap.dias.at(-1), dSel = ap.meses[mes]?.dia;
  const R = M.real(mes), P = M.prev(mes), tot = (o) => (o ? o.MOI + o.MOD : null);
  const dif = (r, p) => (p == null || r == null ? "" : ` · ${r >= p ? "+" : "−"}${nf0(Math.abs(r - p))}`);
  const picoPrev = hist ? Math.max(...hist.meses.map((m) => tot(M.prev(m)))) : null;
  $("#efKpis").innerHTML = [
    card(`Presentes em ${fBR(u[0])}`, nf0(u[1] + u[2] + u[3]), `${nf0(u[1])} MOI · ${nf0(u[2])} MOD · ${nf0(u[3])} terceirizados · ${nf0(u[4])} afastados (resumo da planilha)`),
    card("HH no último dia", u[5] == null ? "—" : nf0((u[5] || 0) + (u[6] || 0) + (u[7] || 0)), u[5] == null ? "" : `${nf0(u[5])} MOI · ${nf0((u[6] || 0) + (u[7] || 0))} MOD + terceiros`),
    cardDuplo(`Efetivo total · ${fMesC(mes)}`, ["Previsto", P ? nf0(tot(P)) : "—"], ["Contratados", nf0(tot(R))], `em ${dSel ? fBR(dSel) : "—"}${P ? ` · diferença ${dif(tot(R), tot(P)).slice(3)}` : " · sem previsto para o mês"}`, P && tot(R) < tot(P) * 0.9 ? "neg" : ""),
    cardDuplo(`MOI · ${fMesC(mes)}`, ["Previsto", P ? nf0(P.MOI) : "—"], ["Contratados", nf0(R?.MOI)], P ? `diferença ${dif(R?.MOI, P.MOI).slice(3)}` : ""),
    cardDuplo(`MOD · ${fMesC(mes)}`, ["Previsto", P ? nf0(P.MOD) : "—"], ["Contratados", nf0(R?.MOD)], `${nf0((R?.MOD ?? 0) - (R?.TER ?? 0))} próprios + ${nf0(R?.TER)} terceirizados${P ? ` · diferença ${dif(R?.MOD, P.MOD).slice(3)}` : ""}`),
    card("Pico previsto", picoPrev == null ? "—" : nf0(picoPrev), hist ? `proposta · ${hist.funcoes.length} funções` : "envie o histograma previsto"),
  ].join("");

  const ms = mesesEfetivo(ap, hist);
  histogramasEfetivo(M, ap, hist, ms, mes, [$("#efMoi"), $("#efMod")], cores(), [$("#efMoiLeg"), $("#efModLeg")]);

  // por linha (função ou grupo): previsto do mês × contratados no último dia apropriado do mês
  const rows = [...M.linhas.values()].map((o) => ({ ...o, p: P?.linhas.get(o.chave) ?? 0, r: R?.linhas.get(o.chave) ?? 0 }))
    .filter((o) => o.p || o.r).sort((a, b) => Math.abs(b.r - b.p) - Math.abs(a.r - a.p));
  $("#efFuncoes").innerHTML = `<thead><tr><th>Função</th><th>Tipo</th><th class="num">Previsto</th><th class="num">Contratados ${dSel ? fBR(dSel).slice(0, 5) : ""}</th><th class="num">Diferença</th></tr></thead><tbody>`
    + (rows.length ? rows.map((o) => { const d = o.r - o.p; return `<tr><td class="quebra">${esc(o.nome)}${o.funcoes.size > 1 ? ` <span class="muted peq">(${o.funcoes.size} funções)</span>` : ""}</td><td>${o.classe}</td><td class="num">${hist ? nf0(o.p) : "—"}</td><td class="num">${nf0(o.r)}</td>
      <td class="num ${d < -0.5 ? "neg" : ""}">${d > 0 ? "+" : d < 0 ? "−" : ""}${nf0(Math.abs(d))}</td></tr>`; }).join("") : `<tr><td colspan="5" class="muted">Sem dados no mês.</td></tr>`) + "</tbody>";
  $("#efFonte").textContent = `${ap.arquivo} · ${ap.nDias ?? ap.dias.length} dias apropriados até ${fBR(u[0])}${hist ? ` · previsto: ${hist.fonte}` : " · histograma previsto ainda não enviado"}. Mensal = contratados no último dia apropriado do mês, com os afastados. MOI/MOD e grupos de funções: como definidos em “Funções: agrupar e classificar”.`;
  return M;
}

// nº da última alteração e da última gravada: diferentes = há alteração não salva
let cfgRev = 0, cfgSalva = 0;
export const configPendente = () => cfgRev !== cfgSalva;
/** Editor da configuração: uma linha por função (das duas fontes), com grupo e classe. salvar(cfg) grava.
    Com alteração não salva, não remonta (trocar tema, tamanho da janela, mês ou semana não a descarta). */
export function desenharConfigEfetivo({ ap, hist, cfg, salvar }) {
  if (configPendente()) return;
  const base = modeloEfetivo(ap, hist, {});                 // sem grupos: uma linha por função, classe da planilha
  const grupos = { ...(cfg?.grupos || {}) }, classe = { ...(cfg?.classe || {}) };
  const funcs = [...base.linhas.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt"));
  const nomesGrupo = () => [...new Set(Object.values(grupos))].sort((a, b) => a.localeCompare(b, "pt"));
  const fonteTxt = (o) => (o.prev && (o.ap[0] + o.ap[1] + o.ap[2]) ? "proposta e apropriação" : o.prev ? "proposta" : "apropriação");
  const desenhar = () => {
    $("#efGruposLista").innerHTML = nomesGrupo().map((g) => `<option value="${esc(g)}">`).join("");
    $("#efCfg").innerHTML = `<thead><tr><th>Função</th><th>Aparece em</th><th>Grupo (conta na mesma linha)</th><th>Classe</th></tr></thead><tbody>`
      + funcs.map((o) => { const k = o.chave, linha = grupos[k] || k, cl = classe[linha];
        return `<tr><td class="quebra">${esc(o.nome)}</td><td class="muted">${fonteTxt(o)}</td>
        <td><input class="inp" list="efGruposLista" data-g="${esc(k)}" value="${esc(grupos[k] || "")}" placeholder="—" aria-label="Grupo de ${esc(o.nome)}"></td>
        <td><select data-c="${esc(k)}" aria-label="Classe de ${esc(o.nome)}"><option value="">Planilha (${grupos[k] ? "—" : o.classePlanilha})</option><option${cl === "MOI" ? " selected" : ""}>MOI</option><option${cl === "MOD" ? " selected" : ""}>MOD</option></select></td></tr>`; }).join("") + "</tbody>";
    $("#efCfg").querySelectorAll("input[data-g]").forEach((i) => (i.onchange = () => {
      const k = i.dataset.g, v = i.value.trim().toUpperCase();
      if (v) grupos[k] = v; else delete grupos[k];
      cfgRev++;
      $("#efCfgMsg").textContent = "Alterações não salvas."; desenhar();
    }));
    $("#efCfg").querySelectorAll("select[data-c]").forEach((sel) => (sel.onchange = () => {
      const k = sel.dataset.c, linha = grupos[k] || k;
      if (sel.value) classe[linha] = sel.value; else delete classe[linha];
      cfgRev++;
      $("#efCfgMsg").textContent = "Alterações não salvas."; desenhar();
    }));
  };
  desenhar();
  $("#efCfgSalvar").onclick = async () => {
    // classes só de linhas que existem (grupos vivos ou funções soltas)
    const vivas = new Set(funcs.map((o) => grupos[o.chave] || o.chave));
    const cl = Object.fromEntries(Object.entries(classe).filter(([k]) => vivas.has(k)));
    $("#efCfgSalvar").disabled = true; $("#efCfgMsg").textContent = "Salvando…";
    const rev = cfgRev;
    try { await salvar({ versao: 1, grupos: { ...grupos }, classe: cl }); cfgSalva = rev; $("#efCfgMsg").textContent = configPendente() ? "Alterações não salvas." : "Salvo."; }
    catch (e) { $("#efCfgMsg").textContent = "Não foi possível salvar: " + (e.message || e); }
    $("#efCfgSalvar").disabled = false;
  };
}
