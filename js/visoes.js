/* Painel Gerencial — telas da fase 2.
   Programação: a programação semanal publicada (semana W0 e as duas seguintes), com PPC, restrições
   (status make-ready), causas de não cumprimento e o histórico do PPC.
   4 meses: Gantt das atividades do cronograma vigente entre a semana de referência e corte + 4 meses
   (retrato.janela), agrupadas pela EAP nível 2: linha de base, realizado e tendência. */
import { isoParaDia, semanaObra } from "./p6.js";
import { apurarPPC, daSemana, encerrada } from "./programacao.js";
import { colunas } from "./graficos.js";
import { $, esc, nf, fP, fData, fDataC, fMes, fBR, COR, DSEM, diaSemana, dica, esconderDica } from "./util.js";

const card = (l, v, sub, cls = "") => `<div class="card kpi ${cls}"><span class="l">${l}</span><span class="v">${v}</span><span class="l">${sub}</span></div>`;

/* ======================================================================= programação */
const LIBERADA = ["100% liberada", "sem restricao"];
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
function pillStatus(s) {
  if (!s) return "";
  const n = norm(s);
  const cls = LIBERADA.includes(n) ? "ok" : /bloquead|atrasad/.test(n) ? "bad" : /tratamento/.test(n) ? "aten" : "bas";
  const ic = cls === "ok" ? "✓" : cls === "bad" ? "✕" : cls === "aten" ? "!" : "↻";
  return `<span class="pill ${cls}" title="Status make-ready">${ic} ${esc(s)}</span>`;
}
const restrito = (x) => x.status && !LIBERADA.includes(norm(x.status));

const AG = { on: false, sel: new Set(), nome: null };           // atividades sendo agrupadas para o PPC
/** ctx: { prog, indice, retrato, aoMarcar() (S/N ou grupo mudou), aoTodas() (repetir os grupos nas outras semanas) } */
export function desenharProgramacao({ prog, indice, retrato, aoMarcar, aoTodas }) {
  const sem = prog.semana, look = prog.lookahead, ppc = prog.ppc;
  const crit = new Set((retrato?.janela?.ativ || []).filter((a) => a[8]).map((a) => a[0]));
  const dIni = isoParaDia(prog.inicio), dFim = isoParaDia(prog.fim);
  const progs = indice?.programacoes || {};   // a anterior começa 7 dias antes (8 na troca de domingo para segunda)
  const ant = progs[Object.keys(progs).filter((i) => i < prog.inicio && isoParaDia(i) >= dIni - 8).sort().at(-1)];

  // KPIs
  const itensSem = sem ? sem.itens.filter((x) => Object.keys(x.dias).some((d) => d >= sem.inicio && d <= sem.fim) || (x.ini <= sem.fim && x.fim >= sem.inicio)) : [];
  const terminam = itensSem.filter((x) => x.fim >= prog.inicio && x.fim <= prog.fim).length;
  const rest = itensSem.filter(restrito);
  const porStatus = {}; rest.forEach((x) => (porStatus[x.status] = (porStatus[x.status] || 0) + 1));
  const lookCrit = look ? look.itens.filter((x) => crit.has(x.idP6)).length : 0;
  $("#pKpis").innerHTML = [
    card("Programação da semana", `até ${fDataC(dFim)}`, `${fDataC(dIni)} a ${fBR(prog.fim)} · emitida em ${fBR(prog.emissao)}`),
    card("Atividades na semana", nf(0).format(itensSem.length), `${terminam} terminam no período${ppc && ppc.programadas < daSemana(sem).length ? ` · valem ${ppc.programadas} no PPC` : ""}`),
    ppc?.ppc != null && encerrada(prog) && card("PPC da semana", fP(ppc.ppc), `${ppc.concluidas} de ${ppc.programadas} concluídas · ${ppc.nao} não`, ppc.ppc < 0.8 ? "neg" : ""),
    ant?.ppc != null && card("PPC da semana anterior", fP(ant.ppc), `${ant.concluidas} de ${ant.programadas}`),
    card("Com restrição", nf(0).format(rest.length), Object.entries(porStatus).map(([s, n]) => `${n} ${esc(s.toLowerCase())}`).join(" · ") || "todas liberadas", rest.length ? "neg" : ""),
    look && card("Próximas 2 semanas", nf(0).format(look.itens.length), `${fDataC(isoParaDia(look.inicio))} a ${fDataC(isoParaDia(look.fim))} · ${lookCrit} no caminho crítico`),
  ].filter(Boolean).join("");

  // histórico do PPC
  // até a última semana encerrada; no máximo 16, ou as que cabem com o rótulo (44 px por coluna)
  const cabem = Math.floor((Math.max(320, $("#gPpc").parentElement.clientWidth - 28) - 58) / 44);
  const hist = Object.entries(progs).filter(([, p]) => encerrada(p)).sort((a, b) => a[0].localeCompare(b[0])).slice(-Math.min(16, cabem));
  const apurados = hist.filter(([, p]) => p.ppc != null);
  if (apurados.length) {
    $("#pPpcVazio").hidden = true; $("#gPpc").hidden = false;
    const c = COR();
    colunas($("#gPpc"), {
      cats: hist.map(([i, p]) => ({ rot: fDataC(semanaObra(i)[1]), dica: `${fBR(i)} a ${fBR(p.fim)} · ${p.concluidas}/${p.programadas}` })),
      series: [{ nome: "PPC", cor: c.prev, vals: hist.map(([, p]) => p.ppc), barra: true }],
      fmtY: (v) => fP(v, 0), fmtRot: fP, rotulos: true, yMax: 1, marcaCat: hist.findIndex(([i]) => i === prog.inicio),
    });
  } else {
    $("#gPpc").hidden = true; $("#pPpcVazio").hidden = false;
  }
  const causas = Object.entries(ppc?.causas || {}).sort((a, b) => b[1] - a[1]);
  $("#pCausas").innerHTML = causas.length
    ? `<thead><tr><th>Causa do não cumprimento</th><th class="num">Atividades</th></tr></thead><tbody>${causas.map(([c, n]) => `<tr><td class="quebra">${esc(c)}</td><td class="num">${n}</td></tr>`).join("")}</tbody>`
    : `<tbody><tr><td class="muted">${ppc?.nao ? "" : "Nenhuma atividade marcada como não concluída."}</td></tr></tbody>`;

  // grade de dias: W0 + W1-W2
  const diasSet = new Set([...(sem?.dias || []), ...(look?.dias || [])]);
  const dias = [...diasSet].sort().map(isoParaDia);
  const cab = dias.map((d) => { const w = diaSemana(d); return `<th class="dia${w === 0 || w === 6 ? " fds" : ""}${d === dFim + 1 ? " corte-col" : ""}" title="${fData(d)}"><span>${DSEM[w]}</span>${fDataC(d).slice(0, 2)}</th>`; }).join("");
  const daSem = new Set(sem ? daSemana(sem) : []);
  if ([...AG.sel].some((x) => !daSem.has(x))) { AG.on = false; AG.sel.clear(); }      // trocou de semana
  const linhaItem = (x, w0) => {
    const ini = isoParaDia(x.ini), fim = isoParaDia(x.fim);
    const cel = dias.map((d) => {
      const on = ini != null && fim != null && d >= ini && d <= fim;
      const w = diaSemana(d), meta = x.dias[new Date(d * 864e5).toISOString().slice(0, 10)];
      const tit = on ? `${fData(d)}${typeof meta === "number" && meta !== 1 ? ` · meta ${nf(2).format(meta)} ${x.un || ""}` : ""}` : "";
      return `<td class="dia${w === 0 || w === 6 ? " fds" : ""}${d === dFim + 1 ? " corte-col" : ""}${on ? (w0 ? " on" : " on prox") : ""}"${tit ? ` title="${esc(tit)}"` : ""}></td>`;
    }).join("");
    // semana W0: marcação S/N (e a causa do N) direto aqui — o PPC é apurado de novo a cada mudança
    const k = w0 ? sem.itens.indexOf(x) : -1;
    const concl = k >= 0 ? `<select class="concl ${x.concl === "S" ? "s" : x.concl === "N" ? "n" : ""}" data-k="${k}" aria-label="Concluída: ${esc(x.nome)}">
        <option value=""${!x.concl ? " selected" : ""}>—</option><option${x.concl === "S" ? " selected" : ""}>S</option><option${x.concl === "N" ? " selected" : ""}>N</option></select>${x.concl === "N"
        ? `<input class="inp causa" data-c="${k}" value="${esc(x.causa || "")}" placeholder="causa" aria-label="Causa: ${esc(x.nome)}">` : ""}` : "";
    const meta = x.metaSem != null ? `${nf(x.metaSem % 1 ? 1 : 0).format(x.metaSem)} ${esc(x.un || "")}` : "";
    const doPpc = k >= 0 && daSem.has(x), grupo = !doPpc ? "" : AG.on && !x.grupo ? `<input type="checkbox" class="ag" data-ag="${k}" ${AG.sel.has(x) ? "checked" : ""} aria-label="Agrupar: ${esc(x.nome)}"> ` : "";
    const selo = doPpc && x.grupo ? ` <span class="pill bas" title="Vale uma só no PPC, junto com as outras de mesmo nome">${esc(x.grupo)}</span>${document.body.dataset.edita ? `<button type="button" class="tira" data-tira="${k}" title="Tirar do grupo" aria-label="Tirar do grupo ${esc(x.grupo)}: ${esc(x.nome)}">✕</button>` : ""}` : "";
    return `<tr><td class="quebra ct">${grupo}<span class="muted">${esc(x.id6)}</span> ${esc(x.nome)}${crit.has(x.idP6) ? ' <span class="pill run" title="caminho crítico no P6">crítica</span>' : ""}${selo}
        <div class="muted peq">${x.pacote ? esc(x.pacote) + " · " : ""}${esc(x.resp || "")}${x.idP6 ? " · P6 " + esc(x.idP6) : ""}${x.obs ? " · " + esc(x.obs) : ""}</div></td>
      <td data-l="Make-ready">${pillStatus(x.status)}</td><td class="num" data-l="Período">${fDataC(ini)}–${fDataC(fim)}</td><td class="num${meta ? "" : " vz"}" data-l="Meta da semana">${meta}</td><td class="c${concl ? "" : " vz"}" data-l="Concluída">${concl}</td>${cel}</tr>`;
  };
  const bloco = (titulo, itens, w0) => {
    if (!itens?.length) return "";
    const porDisc = new Map(); itens.forEach((x) => { const k = x.disc || "(sem disciplina)"; if (!porDisc.has(k)) porDisc.set(k, []); porDisc.get(k).push(x); });
    let h = `<tr class="secao"><td colspan="${5 + dias.length}">${titulo}</td></tr>`;
    for (const [d, xs] of porDisc) h += `<tr class="disc"><td colspan="${5 + dias.length}">${esc(d)} <span class="muted">· ${xs.length}</span></td></tr>` + xs.map((x) => linhaItem(x, w0)).join("");
    return h;
  };
  $("#pGantt").innerHTML = `<thead><tr><th>Atividade</th><th>Make-ready</th><th class="num">Período</th><th class="num">Meta sem.</th><th class="c">Concl.</th>${cab}</tr></thead><tbody>
    ${bloco(`Semana de ${fDataC(dIni)} a ${fDataC(dFim)}`, sem?.itens, true)}
    ${look ? bloco(`Próximas duas semanas (W1–W2) · ${fDataC(isoParaDia(look.inicio))} a ${fDataC(isoParaDia(look.fim))}`, look.itens, false) : ""}</tbody>`;
  if (!document.body.dataset.edita) $("#pGantt").querySelectorAll("select.concl,input.causa").forEach((el) => (el.disabled = true));   // gerente: só leitura
  const mudou = () => { prog.ppc = apurarPPC(sem); aoMarcar?.(); };
  $("#pGantt").querySelectorAll("select.concl").forEach((el) => (el.onchange = () => {
    const x = sem.itens[+el.dataset.k]; x.concl = el.value || null; if (x.concl !== "N") delete x.causa; mudou();
  }));
  $("#pGantt").querySelectorAll("input.causa").forEach((el) => (el.onchange = () => { sem.itens[+el.dataset.c].causa = el.value.trim(); mudou(); }));

  // agrupar: várias atividades que valem uma só no PPC
  const barra = () => {
    const l = [...AG.sel], discs = new Set(l.map((x) => x.disc)), n = $("#pGrupoNome");
    $("#pAgrupar").hidden = AG.on || !sem; $("#pGrupo").hidden = !AG.on;
    if (AG.nome == null) n.value = discs.size === 1 ? [...discs][0] : "";
    $("#pGrupoOk").textContent = l.length ? `Agrupar ${l.length}` : "Agrupar"; $("#pGrupoOk").disabled = l.length < 2 || !n.value.trim();
  };
  const redesenha = () => desenharProgramacao({ prog, indice, retrato, aoMarcar, aoTodas });
  const fecha = () => { AG.on = false; AG.nome = null; AG.sel.clear(); $("#pGrupoTodas").checked = false; };
  $("#pAgrupar").onclick = () => { fecha(); AG.on = true; redesenha(); };
  $("#pGrupoCancelar").onclick = () => { fecha(); redesenha(); };
  $("#pGrupoNome").oninput = (e) => { AG.nome = e.target.value; barra(); };
  $("#pGantt").querySelectorAll("[data-ag]").forEach((el) => (el.onchange = () => { const x = sem.itens[+el.dataset.ag]; el.checked ? AG.sel.add(x) : AG.sel.delete(x); barra(); }));
  $("#pGantt").querySelectorAll("[data-tira]").forEach((el) => (el.onclick = () => {
    const g = sem.itens[+el.dataset.tira].grupo, l = sem.itens.filter((x) => x.grupo === g);
    delete sem.itens[+el.dataset.tira].grupo; if (l.length === 2) l.forEach((x) => delete x.grupo);      // grupo de uma só não existe
    mudou();
  }));
  $("#pGrupoOk").onclick = () => {
    const nome = $("#pGrupoNome").value.trim(), todas = $("#pGrupoTodas").checked;
    AG.sel.forEach((x) => (x.grupo = nome)); fecha(); mudou(); if (todas) aoTodas?.();
  };
  barra();
}

/* ======================================================================= 4 meses */
const J = { abertos: new Set(), todos: false };

/** ctx: { retrato } — redesenha com os filtros atuais da tela. */
export function desenharJanela({ retrato }) {
  const jan = retrato?.janela;
  if (!jan) {
    $("#jAviso").hidden = false; $("#jConteudo").hidden = true;
    return;
  }
  $("#jAviso").hidden = true; $("#jConteudo").hidden = false;
  const C = Object.fromEntries(jan.campos.map((c, i) => [c, i]));
  const ini = isoParaDia(jan.ini), fim = isoParaDia(jan.fim) + 1, N = fim - ini, dd = isoParaDia(retrato.corte);
  const x = (d) => Math.max(0, Math.min(100, ((d - ini) / N) * 100));
  const busca = norm($("#jBusca").value), soCrit = $("#jCrit").checked, verConc = $("#jConc").checked;
  const lista = jan.ativ.filter((a) => (verConc || a[C.status] !== 2) && (!soCrit || a[C.critica])
    && (!busca || norm(a[C.id] + " " + a[C.nome]).includes(busca)));

  // KPIs do período
  const naoConc = jan.ativ.filter((a) => a[C.status] !== 2);
  const atras = naoConc.filter((a) => a[C.fim] != null && a[C.blFim] != null && a[C.fim] > a[C.blFim]);
  const iniciam = naoConc.filter((a) => a[C.status] === 0 && a[C.ini] >= dd && a[C.ini] < fim);
  const terminam = naoConc.filter((a) => a[C.fim] >= dd && a[C.fim] < fim);
  $("#jKpis").innerHTML = [
    card("Período", "4 meses", `${fData(ini)} a ${fData(fim - 1)} · da semana que terminou em ${fData(isoParaDia(retrato.corte))} em diante`),
    card("Atividades abertas", nf(0).format(naoConc.length), `${jan.ativ.length - naoConc.length} já concluídas no período`),
    card("No caminho crítico", nf(0).format(naoConc.filter((a) => a[C.critica]).length), "abertas, folga total ≤ 0"),
    card("Iniciam no período", nf(0).format(iniciam.length), "ainda não iniciadas"),
    card("Terminam no período", nf(0).format(terminam.length), "pela tendência"),
    card("Término depois da LB", nf(0).format(atras.length), "abertas com término da tendência após a linha de base", atras.length ? "neg" : ""),
  ].join("");

  // grupos (EAP nível 2)
  const nomeG = new Map([...retrato.grupos.map((g) => [g.path, g.nome]), ...Object.entries(jan.nomes || {})]);
  const chave = (e) => String(e).split(",").slice(0, 2).join(",");
  const grupos = new Map();
  for (const a of lista) { const k = chave(a[C.eap]); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(a); }

  // cabeçalho do tempo: meses e semanas
  const meses = [], sems = [];
  for (let d = ini; d < fim; d++) { const t = new Date(d * 864e5); if (d === ini || t.getUTCDate() === 1) meses.push(d); }
  for (let d = ini + 1; d < fim; d += 7) sems.push(d);   // semanas de segunda a domingo (calendário do BI)
  const s0 = isoParaDia(retrato.s0);
  const escala = `<div class="gt-escala">${meses.map((d, i) => { const w = x(meses[i + 1] ?? fim) - x(d); return `<span class="gt-mes" style="left:${x(d)}%;width:${w}%">${w > 5 ? fMes(d) : ""}</span>`; }).join("")}</div>
    <div class="gt-escala sem">${sems.map((d) => `<span style="left:${x(d)}%;width:${(7 / N) * 100}%" title="${fDataC(d)} a ${fData(d + 6)}">${fDataC(d + 6)}</span>`).join("")}</div>`;
  const fundo = `style="--sem:${(7 / N) * 100}%;--corte:${x(dd)}%"`;

  const barra = (a) => {
    const i0 = a[C.ini] ?? a[C.blIni], f0 = a[C.fim] ?? a[C.blFim] ?? i0, st = a[C.status];
    let h = "";
    if (a[C.blIni] != null && a[C.blFim] != null && a[C.blFim] >= ini && a[C.blIni] < fim) h += `<i class="gt-lb" style="left:${x(a[C.blIni])}%;width:${Math.max(0.3, x(a[C.blFim] + 1) - x(a[C.blIni]))}%"></i>`;
    if (f0 - i0 <= 0) h += `<i class="gt-marco ${st === 2 ? "feito" : ""}" style="left:${x(i0)}%"></i>`;
    else if (st === 2) h += `<i class="gt-b feito" style="left:${x(i0)}%;width:${x(f0 + 1) - x(i0)}%"></i>`;
    else if (st === 1 && i0 < dd) h += `<i class="gt-b feito" style="left:${x(i0)}%;width:${x(dd) - x(i0)}%"></i><i class="gt-b" style="left:${x(dd)}%;width:${x(f0 + 1) - x(dd)}%"></i>`;
    else h += `<i class="gt-b" style="left:${x(i0)}%;width:${x(f0 + 1) - x(i0)}%"></i>`;
    return h;
  };
  const delta = (a) => (a[C.status] === 2 || a[C.fim] == null || a[C.blFim] == null ? null : a[C.fim] - a[C.blFim]);
  const fDelta = (v) => (v == null ? "" : v > 0 ? `<span class="neg">+${v} d</span>` : v < 0 ? `${v} d` : "0");
  let corpo = "";
  for (const [k, as] of grupos) {
    const aberto = J.todos ? !J.abertos.has(k) : J.abertos.has(k);
    const gi = Math.min(...as.map((a) => a[C.ini] ?? a[C.blIni] ?? Infinity)), gf = Math.max(...as.map((a) => a[C.fim] ?? a[C.blFim] ?? -Infinity));
    const n1 = k.includes(",") ? nomeG.get(k.split(",")[0]) : null, nc = as.filter((a) => a[C.critica] && a[C.status] !== 2).length;
    const piorD = Math.max(...as.map((a) => delta(a) ?? -Infinity));
    corpo += `<tr tabindex="0" class="gt-grupo click" data-g="${esc(k)}"><td><b class="seta">${aberto ? "▾" : "▸"}</b> ${esc(nomeG.get(k) || k)}
        <div class="muted peq">${n1 ? esc(n1) + " · " : ""}${as.length} atividades${nc ? ` · ${nc} críticas` : ""}</div></td>
      <td class="num">${fDataC(gi)}</td><td class="num">${fDataC(gf)}</td><td class="num">${Number.isFinite(piorD) ? fDelta(piorD) : ""}</td>
      <td class="gt" ${fundo}><i class="gt-resumo" style="left:${x(gi)}%;width:${x(gf + 1) - x(gi)}%"></i></td></tr>`;
    if (!aberto) continue;
    for (const a of as) {
      corpo += `<tr class="gt-at${a[C.critica] && a[C.status] !== 2 ? " crit" : ""}" data-id="${esc(a[C.id])}"><td class="quebra"><span class="muted">${esc(a[C.id])}</span> ${esc(a[C.nome])}${a[C.critica] && a[C.status] !== 2 ? ' <span class="pill run">crítica</span>' : ""}</td>
        <td class="num">${fDataC(a[C.ini] ?? a[C.blIni])}</td><td class="num">${fDataC(a[C.fim] ?? a[C.blFim])}</td><td class="num">${fDelta(delta(a))}</td>
        <td class="gt" ${fundo}>${barra(a)}</td></tr>`;
    }
  }
  $("#jGantt").innerHTML = `<thead><tr><th>EAP / atividade</th><th class="num">Início</th><th class="num">Término</th><th class="num" title="término da tendência − término da linha de base">Δ LB</th><th class="gt-cab">${escala}</th></tr></thead>
    <tbody>${corpo || `<tr><td colspan="5" class="muted">Nenhuma atividade com esses filtros.</td></tr>`}</tbody>`;
  $("#jConta").textContent = `${lista.length} de ${jan.ativ.length} atividades`;

  // interação
  $("#jGantt").querySelectorAll("tr.gt-grupo").forEach((tr) => tr.onclick = () => {
    const k = tr.dataset.g; J.abertos.has(k) ? J.abertos.delete(k) : J.abertos.add(k); desenharJanela({ retrato });
  });
  const porId = new Map(jan.ativ.map((a) => [a[C.id], a]));
  const st = ["não iniciada", "em andamento", "concluída"];
  $("#jGantt").querySelectorAll("tr.gt-at td.gt").forEach((td) => {
    const a = porId.get(td.parentElement.dataset.id);
    td.onmousemove = (e) => dica(e, `${a[C.id]} · ${a[C.nome]}`, [
      ["linha de base", `${fData(a[C.blIni])} a ${fData(a[C.blFim])}`],
      [a[C.status] === 2 ? "realizado" : "tendência", `${fData(a[C.ini])} a ${fData(a[C.fim])}`],
      ["situação", st[a[C.status]] + (a[C.critica] && a[C.status] !== 2 ? " · caminho crítico" : "")],
      ["folga total", a[C.folga] == null ? "—" : `${nf(0).format(a[C.folga])} d`],
    ]);
    td.onmouseleave = esconderDica;
  });
}

/** Liga os filtros da visão de 4 meses (uma vez). redesenhar() chama desenharJanela com o retrato atual. */
export function ligarJanela(redesenhar) {
  let t;
  $("#jBusca").oninput = () => { clearTimeout(t); t = setTimeout(redesenhar, 150); };
  $("#jCrit").onchange = redesenhar; $("#jConc").onchange = redesenhar;
  $("#jAbrir").onclick = () => { J.todos = !J.todos; J.abertos.clear(); $("#jAbrir").textContent = J.todos ? "Fechar todos" : "Abrir todos"; redesenhar(); };
}
