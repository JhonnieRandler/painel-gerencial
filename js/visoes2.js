/* Painel Gerencial — telas da fase 3.
   Financeiro: boletim de medição (BM) da competência da semana × linha de base financeira do P6 (o recurso
   de peso soma o valor do contrato em R$): curva acumulada (LB, físico realizado valorizado, medido e
   projeção replanejada do CAPEX), valores mensais, CAPEX por pacote e quadro de faturamento.
   Efetivo: apropriação diária × histograma da proposta — MOI e MOD por mês, efetivo diário e por função. */
import { linhas, colunas, legenda } from "./graficos.js";
import { normFuncao } from "./efetivo.js";
import { $, esc, nf, fP, fBR, fMesC, fMi } from "./util.js";

const card = (l, v, sub, cls = "") => `<div class="card kpi ${cls}"><span class="l">${l}</span><span class="v">${v}</span><span class="l">${sub}</span></div>`;
const cores = () => { const cs = getComputedStyle(document.documentElement), v = (k) => cs.getPropertyValue(k).trim();
  return { prev: v("--s-prev"), real: v("--s-real"), tend: v("--s-tend"), med: v("--s-med"), c5: v("--s-5"), c6: v("--s-6"), c7: v("--s-7") }; };
const acum = (a) => { let s = 0; return a.map((v) => (v == null ? null : (s += v))); };
const proxMes = (am, k = 1) => { const d = new Date(Date.UTC(+am.slice(0, 4), +am.slice(5, 7) - 1 + k, 1)); return d.toISOString().slice(0, 7); };
const mesesEntre = (a, b) => { const out = []; for (let m = a; m <= b; m = proxMes(m)) out.push(m); return out; };

/* ======================================================================= financeiro */
/** ctx: { retrato, bm } — bm = medição da competência (ou null). */
export function desenharFinanceiro({ retrato, bm }) {
  const M = retrato?.mensal;
  if (!bm) { $("#fiVazio").hidden = false; $("#fiConteudo").hidden = true; return; }
  $("#fiVazio").hidden = true; $("#fiConteudo").hidden = false;
  const I = Object.fromEntries(bm.campos.map((c, i) => [c, i]));
  const comp = bm.competencia, C = bm.contrato || retrato?.pesoTotal;
  const doMes = (m) => bm.quadro.find((l) => l[I.comp] === m);
  const ult = doMes(comp) || bm.quadro.at(-1);
  const temP6 = !!M?.meses?.length;
  const somaAte = (serie, ate) => (temP6 ? M.meses.reduce((s, m, i) => s + (m <= ate ? serie[i] : 0), 0) : null);
  const lbAte = somaAte(M?.prev, comp), fisAte = somaAte(M?.real, comp), med = bm.acum?.servicos ?? 0;
  const tp = bm.capex.pacotes[0], iProx = bm.capex.meses.findIndex((m) => m > comp);
  const prox = iProx >= 0 ? { mes: bm.capex.meses[iProx], v: tp?.prev[iProx] } : null;
  const res = (k) => bm.resumo[Object.keys(bm.resumo).find((x) => x.toLowerCase().startsWith(k)) ?? ""];

  $("#fiKpis").innerHTML = [
    card(`BM ${bm.numero} · ${fMesC(comp)}`, fMi(ult?.[I.servicos]), `medição de serviços no mês · ${fP((ult?.[I.servicos] || 0) / C)} do contrato`),
    card("Medido acumulado", fMi(med), `${fP(med / C)} do contrato de ${fMi(C, 1)}`),
    card(`Medido × LB até ${fMesC(comp)}`, temP6 ? `${med - lbAte >= 0 ? "+" : "−"}${fMi(Math.abs(med - lbAte))}` : "—",
      temP6 ? `LB ${fMi(lbAte)} · medido = ${fP(lbAte ? med / lbAte : null, 0)} da LB` : "publique o P6 da semana", temP6 && med < lbAte ? "neg" : ""),
    card("Físico realizado (P6)", temP6 ? fMi(fisAte) : "—", temP6 ? `avanço valorizado · ${fisAte - med >= 0 ? "a medir " + fMi(fisAte - med) : "medido acima do físico " + fMi(med - fisAte)}` : ""),
    card("Faturamento direto", fMi(bm.acum?.fd), `acumulado · ${fP((bm.acum?.fd || 0) / C)} do contrato`),
    card("Líquido do BM", fMi(ult?.[I.liquido]), `pago acumulado ${fMi(res("valor pago"))}`),
    card("Saldo contratual", fMi(res("saldo contratual")), `saldo de adiantamento ${fMi(res("saldo de adiant"))}`),
    card("Próximo BM (projeção)", prox ? fMi(prox.v) : "—", prox ? `${fMesC(prox.mes)} · CAPEX replanejado` : ""),
  ].join("");

  // ---- curva acumulada (R$): eixo mensal do início da LB ao fim da tendência
  const c = cores();
  const ini = [M?.meses?.[0], bm.capex.meses[0], bm.quadro[0]?.[I.comp]].filter(Boolean).sort()[0];
  // último mês com algum valor previsto (o CAPEX traz meses zerados no fim)
  const ultCom = (ks, vs) => ks.filter((k, i) => Math.abs(vs[i] || 0) > 1).at(-1);
  const fim = [M && ultCom(M.meses, M.prev), M && ultCom(M.meses, M.tend), tp && ultCom(bm.capex.meses, tp.prev)].filter(Boolean).sort().at(-1);
  const meses = mesesEntre(ini, fim), n = meses.length;
  const porMes = (ks, vs) => meses.map((m) => { const i = ks.indexOf(m); return i < 0 ? 0 : vs[i] || 0; });
  const mesCorte = retrato?.corte?.slice(0, 7);
  const lb = temP6 ? acum(porMes(M.meses, M.prev)) : null;
  const fis = temP6 ? acum(porMes(M.meses, M.real)).map((v, i) => (meses[i] <= mesCorte ? v : null)) : null;
  const medM = meses.map((m) => (m <= comp ? doMes(m)?.[I.servicos] || 0 : null));
  const medA = acum(medM.map((v) => v ?? 0)).map((v, i) => (meses[i] <= comp ? v : null));
  const iComp = meses.indexOf(comp);
  const proj = meses.map((m, i) => (i < iComp ? null : i === iComp ? medA[i] : null));
  for (let i = iComp + 1; i < n; i++) { const k = bm.capex.meses.indexOf(meses[i]); proj[i] = proj[i - 1] + (k >= 0 && bm.capex.tipos[k] === "replan" ? tp.prev[k] || 0 : 0); }
  const series = [
    lb && { nome: "Previsto (LB)", cor: c.prev, vals: lb },
    fis && { nome: "Físico realizado", cor: c.real, vals: fis },
    { nome: "Medido (BM)", cor: c.med, vals: medA },
    { nome: "Projeção", cor: c.tend, vals: proj, tracejado: true },
  ].filter(Boolean);
  legenda($("#fiLegCurva"), series);
  const W = $("#fiCurva").clientWidth || 900, passo = Math.max(1, Math.ceil(n / Math.max(4, Math.floor(W / 70))));
  const mi = (v) => "R$ " + nf(v >= 1e8 || v === 0 ? 0 : 1).format(v / 1e6) + " mi";
  linhas($("#fiCurva"), { n, series, fmtY: mi, yMax: Math.max(C, ...series.flatMap((s) => s.vals.filter((v) => v != null))),
    ticks: meses.map((m, i) => ({ i, rot: fMesC(m) })).filter((_, i) => i % passo === 0),
    rotX: (i) => `${fMesC(meses[i])}${meses[i] <= comp ? "" : " · projeção"}`, marcaI: iComp, marcaRot: `BM ${bm.numero}` });

  // ---- mensal: 6 meses fechados + 6 à frente
  const j0 = Math.max(0, iComp - 5), j1 = Math.min(n - 1, iComp + 6);
  const cats = [], vLb = [], vMed = [], vProj = [];
  for (let i = j0; i <= j1; i++) {
    cats.push({ rot: fMesC(meses[i]), dica: fMesC(meses[i]) });
    vLb.push(lb ? lb[i] - (i ? lb[i - 1] : 0) : null);
    vMed.push(i <= iComp ? medM[i] : null);
    vProj.push(i > iComp ? proj[i] - proj[i - 1] : null);
  }
  const sM = [lb && { nome: "Previsto (LB)", cor: c.prev, vals: vLb }, { nome: "Medido (BM)", cor: c.med, vals: vMed }, { nome: "Projeção", cor: c.tend, vals: vProj }].filter(Boolean);
  legenda($("#fiLegMensal"), sM);
  colunas($("#fiMensal"), { cats, series: sM, fmtY: mi, marcaCat: iComp - j0 });

  // ---- CAPEX por pacote
  const ate = bm.capex.meses.map((m) => m <= comp);
  const soma = (a, f) => a.reduce((s, v, i) => s + (f(i) ? v || 0 : 0), 0);
  const nivel = (p) => (!p.codigo ? 0 : /\.\d{2}$/.test(p.codigo) ? 1 : 2);
  $("#fiCapex").innerHTML = `<thead><tr><th>Pacote</th><th class="num">Valor</th><th class="num">Previsto até ${fMesC(comp)}</th><th class="num">Medido até ${fMesC(comp)}</th>
      <th class="num">Desvio</th><th class="num">% medido</th><th class="num">${prox ? fMesC(prox.mes) + " (proj.)" : "Próximo"}</th><th class="num">Saldo</th></tr></thead><tbody>`
    + bm.capex.pacotes.map((p) => {
      const pr = soma(p.prev, (i) => ate[i]), me = soma(p.real, (i) => ate[i]), d = me - pr, nv = nivel(p);
      return `<tr class="${nv === 0 ? "total" : nv === 1 ? "sub" : ""}"><td><span class="nivel" style="--n:${nv}">${esc(p.nome)}</span></td><td class="num">${fMi(p.total)}</td>
        <td class="num">${fMi(pr)}</td><td class="num">${fMi(me)}</td><td class="num ${d < -1 ? "neg" : ""}">${d >= 0 ? "+" : "−"}${fMi(Math.abs(d)).replace("R$ ", "")}</td>
        <td class="num">${fP(p.total ? me / p.total : null, 1)}</td><td class="num">${iProx >= 0 ? fMi(p.prev[iProx]) : "—"}</td><td class="num">${fMi(p.total - me)}</td></tr>`;
    }).join("") + "</tbody>";

  // ---- quadro de faturamento
  const v = (x) => (x == null ? "—" : nf(2).format(x / 1e6));
  const lin = (l, tot = false) => `<tr class="${tot ? "total" : ""}"><td>${tot ? "Acumulado" : l[I.n] === 0 ? "Adiantamento" : "BM " + l[I.n]}</td><td>${tot ? "" : fMesC(l[I.comp])}</td>
    <td class="num">${v(l[I.servicos])}</td><td class="num">${v(l[I.fd])}</td><td class="num">${v(l[I.bruto])}</td><td class="num">${v(l[I.retencao])}</td>
    <td class="num">${v(l[I.descAdiant])}</td><td class="num">${v((l[I.iss] || 0) + (l[I.inss] || 0))}</td><td class="num">${v(l[I.glosa])}</td><td class="num">${v(l[I.liquido])}</td></tr>`;
  const A = bm.acum ? bm.campos.map((k) => bm.acum[k] ?? null) : null;
  $("#fiQuadro").innerHTML = `<thead><tr><th>BM</th><th>Competência</th><th class="num">Medição de serviços</th><th class="num">Fat. direto</th><th class="num">Valor bruto (NF)</th>
    <th class="num">Retenção</th><th class="num">Desc. adiant.</th><th class="num">ISS + INSS</th><th class="num">Glosa</th><th class="num">Líquido</th></tr></thead><tbody>`
    + bm.quadro.map((l) => lin(l)).join("") + (A ? lin(A, true) : "") + "</tbody>";
  $("#fiFonte").textContent = `${bm.arquivo} · BM ${bm.numero} · período ${bm.periodo} · valores em R$ milhões`;
}

/* ======================================================================= efetivo */
/** ctx: { ap (apropriação), hist (histograma previsto), mes ("aaaa-mm" escolhido) } */
export function desenharEfetivo({ ap, hist, mes }) {
  if (!ap) { $("#efVazio").hidden = false; $("#efConteudo").hidden = true; return; }
  $("#efVazio").hidden = true; $("#efConteudo").hidden = false;
  const c = cores(), nf0 = (v) => nf(0).format(v ?? 0), nf1 = (v) => (v == null ? "—" : nf(v < 10 ? 1 : 0).format(v));
  // médias diárias por mês (presentes) — do resumo diário da própria obra
  const porMes = {};
  for (const d of ap.dias) { const m = d[0].slice(0, 7), o = porMes[m] ??= { n: 0, moi: 0, mod: 0, ter: 0, hh: 0, hhN: 0 };
    o.n++; o.moi += d[1]; o.mod += d[2]; o.ter += d[3]; if (d[5] != null) { o.hh += (d[5] || 0) + (d[6] || 0) + (d[7] || 0); o.hhN++; } }
  const media = (m, k) => (porMes[m] ? porMes[m][k] / porMes[m].n : null);
  const prevMes = (m, tipo) => { if (!hist) return null; const i = hist.meses.indexOf(m); return i < 0 ? null : hist.funcoes.reduce((s, f) => s + (!tipo || f.tipo === tipo ? f.v[i] : 0), 0); };
  const u = ap.dias.at(-1);
  const tot = (m) => (porMes[m] ? media(m, "moi") + media(m, "mod") + media(m, "ter") : null);
  const pm = prevMes(mes), rm = tot(mes);
  const picoPrev = hist ? Math.max(...hist.meses.map((m) => prevMes(m))) : null;
  $("#efKpis").innerHTML = [
    card(`Presentes em ${fBR(u[0])}`, nf0(u[1] + u[2] + u[3]), `${nf0(u[1])} MOI · ${nf0(u[2])} MOD · ${nf0(u[3])} terceirizados`),
    card("Afastados / ausentes", nf0(u[4]), `no último dia · ${nf0(u[1] + u[2] + u[3] + u[4])} mobilizados`),
    card("HH no último dia", u[5] == null ? "—" : nf0((u[5] || 0) + (u[6] || 0) + (u[7] || 0)), u[5] == null ? "" : `${nf0(u[5])} MOI · ${nf0((u[6] || 0) + (u[7] || 0))} MOD + terceiros`),
    card(`Média diária ${fMesC(mes)}`, nf1(rm), pm != null ? `previsto na proposta ${nf0(pm)} · ${rm >= pm ? "+" : ""}${nf0(rm - pm)}` : "sem previsto para o mês", pm != null && rm < pm * 0.9 ? "neg" : ""),
    card(`MOI ${fMesC(mes)}`, nf1(media(mes, "moi")), hist ? `previsto ${nf0(prevMes(mes, "MOI"))}` : ""),
    card(`MOD ${fMesC(mes)}`, nf1(media(mes, "mod") + media(mes, "ter")), `${nf1(media(mes, "mod"))} próprios + ${nf1(media(mes, "ter"))} terceirizados${hist ? ` · previsto ${nf0(prevMes(mes, "MOD"))}` : ""}`),
    card("Pico previsto", picoPrev == null ? "—" : nf0(picoPrev), hist ? `proposta · ${hist.funcoes.length} funções` : "envie o histograma previsto"),
  ].join("");

  // histogramas mensais (MOI e MOD): todo o horizonte da proposta
  const ms = mesesEntre([hist?.meses[0], ap.dias[0][0].slice(0, 7)].filter(Boolean).sort()[0], [hist?.meses.at(-1), u[0].slice(0, 7)].filter(Boolean).sort().at(-1));
  const iSel = ms.indexOf(mes);
  for (const [id, tipo, real] of [["efMoi", "MOI", (m) => media(m, "moi")], ["efMod", "MOD", (m) => (porMes[m] ? media(m, "mod") + media(m, "ter") : null)]]) {
    const s = [hist && { nome: "Previsto (proposta)", cor: c.prev, vals: ms.map((m) => prevMes(m, tipo)) }, { nome: "Realizado (média diária)", cor: c.real, vals: ms.map(real) }].filter(Boolean);
    legenda($("#" + id + "Leg"), s);
    colunas($("#" + id), { cats: ms.map((m) => ({ rot: fMesC(m).slice(0, 3), sub: m.slice(2, 4), dica: `${tipo} · ${fMesC(m)}${porMes[m] ? ` · ${porMes[m].n} dias apropriados` : ""}` })),
      series: s, fmtY: (v) => nf(0).format(v), marcaCat: iSel });
  }

  // efetivo diário (últimos 60 dias)
  const ds = ap.dias.slice(-60);
  const sD = [{ nome: "MOI", cor: c.c5, vals: ds.map((d) => d[1]) }, { nome: "MOD próprio", cor: c.c6, vals: ds.map((d) => d[2]) }, { nome: "Terceirizados", cor: c.c7, vals: ds.map((d) => d[3]) }];
  legenda($("#efDiaLeg"), sD);
  const W = $("#efDia").clientWidth || 800, passo = Math.max(1, Math.ceil(ds.length / Math.max(4, Math.floor(W / 60))));
  linhas($("#efDia"), { n: ds.length, series: sD, fmtY: (v) => nf(0).format(v),
    ticks: ds.map((d, i) => ({ i, rot: d[0].slice(8, 10) + "/" + d[0].slice(5, 7) })).filter((_, i) => i % passo === 0),
    rotX: (i) => `${fBR(ds[i][0])} · ${nf0(ds[i][1] + ds[i][2] + ds[i][3])} presentes · ${nf0(ds[i][4])} afastados` });

  // por função no mês: previsto × realizado
  const real = ap.meses[mes], dias = real?.dias || 0, linhasF = new Map();
  if (hist) { const i = hist.meses.indexOf(mes); for (const f of hist.funcoes) { const k = normFuncao(f.funcao), o = linhasF.get(k) ?? { nome: f.funcao, tipo: f.tipo, prev: 0, real: 0 }; o.prev += i < 0 ? 0 : f.v[i]; linhasF.set(k, o); } }
  for (const [k, [soma, cl]] of Object.entries(real?.funcoes || {})) { const o = linhasF.get(k) ?? { nome: ap.nomesFuncao[k] || k, tipo: cl === "MOI" ? "MOI" : "MOD", prev: 0, real: 0 }; o.real += soma / dias; linhasF.set(k, o); }
  const rows = [...linhasF.values()].filter((o) => o.prev || o.real).sort((a, b) => Math.abs(b.real - b.prev) - Math.abs(a.real - a.prev));
  $("#efFuncoes").innerHTML = `<thead><tr><th>Função</th><th>Tipo</th><th class="num">Previsto</th><th class="num">Realizado (média)</th><th class="num">Diferença</th></tr></thead><tbody>`
    + (rows.length ? rows.map((o) => { const d = o.real - o.prev; return `<tr><td class="quebra">${esc(o.nome)}</td><td>${o.tipo}</td><td class="num">${hist ? nf1(o.prev) : "—"}</td><td class="num">${nf1(o.real)}</td>
      <td class="num ${d < -0.5 ? "neg" : ""}">${d > 0 ? "+" : ""}${nf1(d)}</td></tr>`; }).join("") : `<tr><td colspan="5" class="muted">Sem dados no mês.</td></tr>`) + "</tbody>";
  $("#efFonte").textContent = `${ap.arquivo} · ${ap.dias.length} dias até ${fBR(u[0])}${hist ? ` · previsto: ${hist.fonte}` : " · histograma previsto ainda não enviado"}. Funções casadas pelo nome (sem acento e sem “noturno”).`;
}
