/* Controle de projetos da Engenharia ("CONTROLE DE PROJETOS EXE revNN.xlsx"): leitura da aba RESUMO e a aba Projetos.
   A situação segue a do dashboard da própria planilha, pela coluna "Status documento" da Planave:
   EMITIDO = liberado para construção, REVISÃO FINAL = sem objeções, REVISÃO = em revisão no CSD, VERIFICAÇÃO… = em análise
   no cliente; sem emissão para a Planave = aguardando emissão. Os cancelados não entram nas contas.
   Só o que a tela usa é guardado: nada de caminhos de pasta nem nomes de pessoas. */
import { $, esc, nf, fP, fBR } from "./util.js";
import { SITUACOES, ordemRev, situacaoTipos } from "../../controles/js/projetos.js";

const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toUpperCase();
const txt = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
const n0 = (v) => nf(0).format(v);
/** Data da planilha: Date, ou texto "dd/mm/aaaa" (há dos dois na mesma coluna). */
function iso(v) {
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`;
  const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(txt(v));
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

/** Abas que identificam a planilha, ou null. */
export const abaProjetos = (nomes) => (nomes.some((n) => norm(n) === "STATUS PLANAVE") && nomes.find((n) => norm(n) === "RESUMO")) || null;

const CAMPOS = ["cod", "titulo", "tipo", "disc", "sit", "rev", "emissao", "retorno", "dataRet", "wos"];
/** Número da revisão da planilha, pelo nome do arquivo ("… EXE rev14.xlsx" → 14), ou null. É ele que diz qual é a mais nova:
    a data do arquivo muda a cada cópia ou salvamento (a rev12 foi salva depois da rev13). */
export const numeroRevisao = (arquivo) => { const m = /(?<!p)rev[\s._-]*0*(\d{1,4})(?!\d)/i.exec(arquivo); return m ? +m[1] : null; };
/** Revisões publicadas (índice), da mais nova para a mais antiga. */
export const revisoes = (indice) => Object.values(indice?.projetos || {}).sort((a, b) => b.num - a.num);
/** O que conferir antes de publicar a revisão `d`, dadas as já publicadas. */
export function avisosRevisao(d, publicadas) {
  const out = [], nova = publicadas[0];
  if (publicadas.some((r) => r.num === d.num)) out.push(`A rev${d.num} já está publicada: ela será substituída.`);
  if (nova && d.num < nova.num) out.push(`A rev${d.num} é anterior à rev${nova.num} e entra só no histórico: as cores, os avisos e os números continuam os da rev${nova.num}.`);
  // só contra a mais nova: é ela que manda nos controles, e um número errado no nome trocaria quem manda
  const troca = nova?.ate && d.ate && ((d.num > nova.num && d.ate < nova.ate) || (d.num < nova.num && d.ate > nova.ate));
  if (troca) out.push(`Confira o número no nome do arquivo: a rev${d.num} tem dados até ${fBR(d.ate)} e a rev${nova.num}, até ${fBR(nova.ate)}. A ordem das datas não bate com a dos números.`);
  return { textos: out, foraDeOrdem: !!troca };
}

/** Lê a planilha: { arquivo, num, ate, campos, docs: [[…]], avisos }. num = revisão; ate = última emissão ou retorno nela
    (aaaa-mm-dd), sem contar datas depois de `hoje` (erro de digitação). */
export function lerProjetos(wb, XLSX, aba, arquivo = "", hoje = "9999") {
  const num = numeroRevisao(arquivo);
  if (num == null) throw new Error("Projetos: falta o número da revisão no nome do arquivo (ex.: rev14). É por ele que o painel sabe qual planilha é a mais nova");
  const L = XLSX.utils.sheet_to_json(wb.Sheets[aba], { header: 1, raw: true, defval: null, blankrows: false });
  const h = L.findIndex((l) => l.some((c) => norm(c) === "NUMERACAO DO PROJETO"));
  if (h < 0) throw new Error(`Projetos: não achei o cabeçalho (Numeração do projeto) na aba ${aba}`);
  const col = (t, de = 0) => { const i = L[h].findIndex((c, k) => k >= de && norm(c).startsWith(t)); if (i < 0) throw new Error(`Projetos: falta a coluna "${t}" na aba ${aba}`); return i; };
  // os mesmos títulos se repetem nos blocos do consórcio, da Wosniak e da Planave: cada um começa no próprio "Status emissão"
  const W = col("STATUS EMISSAO WOSNIAK"), P = col("STATUS EMISSAO PLANAVE");
  const c = { cod: col("NUMERACAO DO PROJETO"), titulo: col("NOME DO DOCUMENTO"), tipo: col("TIPO"), disc: col("DISCIPLINA"), wos: col("STATUS DE ANALISE", W),
    emit: P, rev: col("ULTIMA REVISAO", P), emissao: col("DATA ULTIMA REVISAO", P), sdoc: col("STATUS DOCUMENTO", P), retorno: col("STATUS DE ANALISE", P), dataRet: col("DATA DE ANALISE", P) };
  const cRevW = L[h].findIndex((x, k) => k >= W && k < P && norm(x).startsWith("REVISAO DE ANALISE"));      // pode faltar nas planilhas antigas
  const vistos = new Set(), avisos = [], docs = [], estranhos = new Set(); let repetidos = 0;
  for (const l of L.slice(h + 1)) {
    const cod = norm(l[c.cod]).replace(/ /g, "");
    if (!/^WS-F3-.+-\d{5}$/.test(cod)) continue;
    if (vistos.has(cod)) { repetidos++; continue; }
    vistos.add(cod);
    const s = norm(l[c.sdoc]), emitido = norm(l[c.emit]) === "EMITIDO";
    const sit = s === "CANCELADO" ? "cancelado" : !emitido ? "aguardando" : s === "EMITIDO" ? "liberado" : s === "REVISAO FINAL" ? "semobj" : s === "REVISAO" ? "revisao" : "analise";
    if (sit === "analise" && !s.startsWith("VERIFICACAO")) estranhos.add(txt(l[c.sdoc]) || "(vazio)");
    // parecer da Wosniak sobre uma revisão anterior não vale para a atual: vai com a revisão ("NAP na rev. 1")
    let wos = norm(l[c.wos]); wos = /^(APR|APC|NAP)$/.test(wos) ? wos : "";
    const revW = cRevW < 0 ? null : ordemRev(norm(l[cRevW])), revP = ordemRev(norm(l[c.rev]));
    if (wos && revW != null && revP != null && revW < revP) wos += ` na rev. ${norm(l[cRevW])}`;
    docs.push([cod.replace(/^WS-F3-CON-ENG-/, ""), txt(l[c.titulo]).replace(/^PROJETO EXECUTIVO\s*[–-]\s*/i, ""), norm(l[c.tipo]) === "BASICO" ? "Básico" : "Executivo", txt(l[c.disc]).toUpperCase(), sit,
      emitido ? txt(l[c.rev]).toUpperCase() : "", emitido ? iso(l[c.emissao]) : null, txt(l[c.retorno]).toUpperCase(), iso(l[c.dataRet]), wos]);
  }
  if (!docs.length) throw new Error(`Projetos: nenhum documento na aba ${aba}`);
  if (repetidos) avisos.push(`${repetidos} ${repetidos > 1 ? "linhas repetem um código e foram ignoradas" : "linha repete um código e foi ignorada"} (vale a primeira).`);
  if (estranhos.size) avisos.push(`Situação não reconhecida, contada como em análise: ${[...estranhos].join(", ")}.`);
  const semRet = docs.filter((d) => d[4] === "liberado" && !d[7]).length;
  if (semRet) avisos.push(`${semRet} ${semRet > 1 ? "documentos aparecem como liberados" : "documento aparece como liberado"} sem o retorno da Planave preenchido.`);
  const ate = docs.flatMap((d) => [d[6], d[8]]).filter((x) => x && x <= hoje).sort().pop() || null;
  return { arquivo, num, ate, campos: CAMPOS, docs, avisos };
}

const abrir = (P) => P.docs.map((d) => Object.fromEntries(P.campos.map((k, i) => [k, d[i]])));

/** O que mudou de uma revisão para a outra, documento a documento, pelo código: documentos novos, retirados, de revisão ou de situação. */
export function mudancas(antes, agora) {
  const A = new Map(abrir(antes).map((d) => [d.cod, d])), out = [];
  for (const d of abrir(agora)) {
    const a = A.get(d.cod); A.delete(d.cod);
    if (!a) out.push([d.cod, null, [d.rev, d.sit]]);
    else if (a.rev !== d.rev || a.sit !== d.sit) out.push([d.cod, [a.rev, a.sit], [d.rev, d.sit]]);
  }
  for (const a of A.values()) out.push([a.cod, [a.rev, a.sit], null]);
  return out;
}

const VIVAS = ["liberado", "semobj", "analise", "revisao", "aguardando"];
export function contar(P) {
  const D = abrir(P).filter((d) => d.sit !== "cancelado"), por = Object.fromEntries(VIVAS.map((s) => [s, 0]));
  for (const d of D) por[d.sit]++;
  return { total: D.length, emitidos: D.length - por.aguardando, cancelados: P.docs.length - D.length, por };
}
export const resumoProjetos = (P) => { const { total, emitidos, por } = contar(P); return { num: P.num, ate: P.ate, arquivo: P.arquivo, total, emitidos, liberados: por.liberado }; };
/** Resumo para os outros controles (controles/js/projetos.js): só código, revisão, situação, emissão, retorno e análise da Wosniak. */
export const projetosComum = (P) => ({ num: P.num, ate: P.ate, docs: Object.fromEntries(abrir(P).map((d) => [d.cod, [d.rev, d.sit, d.emissao, d.dataRet, d.retorno, d.wos]])) });
/** Situação de cada tipo de peça e de cada desenho de armação das estacas, para as cores das plantas: { premoldados, estacas }.
    Vai para todos com acesso aprovado: só a situação, sem o motivo. Quais desenhos valem está no site de cada um (js/dados).
    Falhou em ler um dos sites: lança erro, e nada é publicado. */
const LISTAS = { premoldados: ["controle-pre-moldados", "planta.js", "window.PLANTA = "], estacas: ["controle-estacas", "projetos.js", "window.ESTACAS_PROJ = "] };
export async function coresDosControles(P) {
  const docs = projetosComum(P).docs, out = {};
  for (const [id, [repo, arq, marca]] of Object.entries(LISTAS)) {
    let t = null;
    for (const site of [repo, id]) {      // no ar, e a pasta no computador
      const r = await fetch(`../${site}/js/dados/${arq}`, { cache: "no-cache" }).catch(() => null);
      if (r?.ok) { t = await r.text(); break; }
    }
    if (!t) throw new Error(`não consegui ler os desenhos no site de ${id === "estacas" ? "Estacas" : "Pré-moldados"}; nada foi publicado. Tente de novo`);
    const { liberacao } = JSON.parse(t.slice(t.indexOf(marca) + marca.length).trim().replace(/;$/, ""));
    out[id] = Object.fromEntries(Object.entries(situacaoTipos(liberacao, docs)).map(([k, v]) => [k, v.sit]));
  }
  return out;
}

/* ---------------------------------------------------------------- tela */
const PILL = { liberado: "ok", semobj: "run", analise: "aten", revisao: "bad", aguardando: "todo", cancelado: "todo" };
const pill = (s) => `<span class="pill ${PILL[s]}">${SITUACOES[s]}</span>`;
const F = { sit: "", disc: "", busca: "", mudou: false, tudo: false };
const LIMITE = 60;
const disciplina = (s) => (s === "HVAC" ? s : s.charAt(0) + s.slice(1).toLowerCase());

/** P = revisão mais nova; revs = resumo das publicadas (revisoes()); antes = revisão com que comparar, ou null; aoComparar(num). */
export function desenharProjetos(P, { publicadas = [], antes: base = null, aoComparar } = {}) {
  const { total, emitidos, cancelados, por } = contar(P), D = abrir(P), V = D.filter((d) => d.sit !== "cancelado");
  $("#pjFonte").textContent = `${P.arquivo}${P.ate ? ` · dados até ${fBR(P.ate)}` : ""}${cancelados ? ` · ${n0(cancelados)} cancelados fora das contas` : ""}`;
  const pct = (n) => fP(total ? n / total : null, 1);
  const revs = {}; for (const d of V) if (d.sit === "analise") revs[d.rev] = (revs[d.rev] || 0) + 1;
  const porRev = Object.entries(revs).sort((a, b) => ordemRev(a[0]) - ordemRev(b[0])).map(([r, n]) => `${esc(r)}: ${n}`).join(" · ");
  const kpi = (s, l, v, sub) => `<button type="button" class="card kpi pj-kpi" data-sit="${s}" aria-pressed="${F.sit === s}"><span class="l">${l}</span><span class="v">${n0(v)}</span><span class="l">${sub}</span></button>`;
  $("#pjKpis").innerHTML = kpi("", "Total de documentos", total, "básico e executivo") + kpi("emitidos", "Emitidos", emitidos, `${pct(emitidos)} do total`)
    + kpi("analise", SITUACOES.analise, por.analise, porRev ? `por revisão · ${porRev}` : "nenhum") + kpi("revisao", SITUACOES.revisao, por.revisao, `${pct(por.revisao)} do total`)
    + kpi("semobj", SITUACOES.semobj, por.semobj, "falta emitir para construção") + kpi("liberado", SITUACOES.liberado, por.liberado, `${pct(por.liberado)} do total`);

  const parte = (s) => (por[s] ? `<i class="pj-${s}" style="flex-grow:${por[s]}" title="${SITUACOES[s]}: ${por[s]}"></i>` : "");
  $("#pjStatus").innerHTML = `<div class="pj-pilha" role="img" aria-label="${VIVAS.map((s) => `${SITUACOES[s]}: ${por[s]}`).join("; ")}">${VIVAS.map(parte).join("")}</div>
    <ul class="pj-leg">${VIVAS.map((s) => `<li><i class="pj-${s}"></i>${SITUACOES[s]} <b>${n0(por[s])}</b> <span class="muted">${pct(por[s])}</span></li>`).join("")}</ul>`;

  // barras: `fundo` = referência em cinza (total), `frente` = o que interessa
  const barras = (linhas, a, b) => { const max = Math.max(1, ...linhas.map((l) => Math.max(l[1], l[2])));
    return `<div class="pj-leg2"><span><i class="${a[1]}"></i>${a[0]}</span><span><i class="${b[1]}"></i>${b[0]}</span></div>` + linhas.map(([n, x, y]) => `<div class="pj-lin"><span>${esc(n)}</span>
      <div><div class="pj-b"><i class="${a[1]}" style="width:${(x / max) * 100}%"></i><b>${n0(x)}</b></div><div class="pj-b"><i class="${b[1]}" style="width:${(y / max) * 100}%"></i><b>${n0(y)}</b></div></div></div>`).join(""); };
  const discs = [...new Set(V.map((d) => d.disc))].map((s) => { const l = V.filter((d) => d.disc === s); return [disciplina(s), l.length, l.filter((d) => d.sit !== "aguardando").length, s]; }).sort((a, b) => b[1] - a[1]);
  $("#pjDisc").innerHTML = barras(discs, ["Total", "pj-aguardando"], ["Emitidos", "pj-emitido"]);
  const dias = [...new Set(V.map((d) => d.emissao).filter(Boolean))].sort().slice(-10);
  $("#pjDatas").innerHTML = barras(dias.map((i) => { const l = V.filter((d) => d.emissao === i); return [fBR(i).slice(0, 5), l.length, l.filter((d) => d.sit === "liberado").length]; }), ["Emitidos na data", "pj-emitido"], ["Destes, já liberados", "pj-liberado"]);

  // evolução: um par de barras por revisão publicada
  $("#pjEvolucao").hidden = publicadas.length < 2;
  $("#pjEvo").innerHTML = barras(publicadas.slice(0, 12).reverse().map((r) => [`rev${r.num}${r.ate ? ` · ${fBR(r.ate).slice(0, 5)}` : ""}`, r.emitidos, r.liberados]), ["Emitidos", "pj-emitido"], ["Liberados para construção", "pj-liberado"]);

  const M = new Map((base ? mudancas(base, P) : []).map((m) => [m[0], m])), outras = publicadas.filter((r) => r.num < P.num);
  if (!base) F.mudou = false;
  $("#pjBase").hidden = !base; $("#pjBase").innerHTML = outras.map((r) => `<option value="${r.num}">Comparar com a rev${r.num}${r.ate ? ` (${fBR(r.ate).slice(0, 5)})` : ""}</option>`).join("");
  if (base) $("#pjBase").value = base.num;
  $("#pjBase").onchange = (e) => { F.mudou = true; aoComparar(+e.target.value); };
  $("#pjMudou").hidden = !base; $("#pjMudou").setAttribute("aria-pressed", F.mudou); $("#pjMudou").textContent = `Só o que mudou (${M.size})`;
  $("#pjSit").innerHTML = `<option value="">Situações</option><option value="emitidos">Emitidos</option>` + [...VIVAS, "cancelado"].map((s) => `<option value="${s}">${SITUACOES[s]}</option>`).join("");
  $("#pjDiscSel").innerHTML = `<option value="">Disciplinas</option>` + discs.map((d) => `<option value="${esc(d[3])}">${esc(d[0])}</option>`).join("");
  $("#pjSit").value = F.sit; $("#pjDiscSel").value = F.disc; $("#pjBusca").value = F.busca;

  const lista = () => {
    const termos = norm(F.busca).split(" ").filter(Boolean);
    const vivos = new Set(D.map((d) => d.cod)), fora = F.mudou ? [...M.values()].filter((m) => !vivos.has(m[0])).map((m) => ({ cod: m[0], titulo: "Saiu da planilha", disc: "", tipo: "", sit: m[1][1], rev: m[1][0] })) : [];
    const R = [...D, ...fora].filter((d) => (!F.sit ? d.sit !== "cancelado" || F.mudou : F.sit === "emitidos" ? !["aguardando", "cancelado"].includes(d.sit) : d.sit === F.sit)
      && (!F.disc || d.disc === F.disc) && (!F.mudou || M.has(d.cod)) && termos.every((t) => norm(`${d.cod} ${d.titulo}`).includes(t)));
    const antes = (d) => { const m = M.get(d.cod); return !m ? "" : !m[1] ? "novo na planilha" : !m[2] ? "" : `antes: ${m[1][0] ? `rev. ${m[1][0]}, ` : ""}${SITUACOES[m[1][1]].toLowerCase()}`; };
    const v = F.tudo ? R : R.slice(0, LIMITE);
    $("#pjN").textContent = `${n0(R.length)} ${R.length === 1 ? "documento" : "documentos"}`;
    $("#pjLista").innerHTML = `<thead><tr><th>Documento</th><th>Título</th><th>Disciplina</th><th>Rev.</th><th>Situação</th><th>Emissão</th><th>Retorno do cliente</th></tr></thead><tbody>`
      + (v.map((d) => `<tr><td><b>${esc(d.cod)}</b></td><td class="quebra larga">${esc(d.titulo)}</td><td>${d.disc ? `${esc(disciplina(d.disc))}<br><span class="muted">${esc(d.tipo)}</span>` : ""}</td><td>${esc(d.rev || "–")}</td>
        <td>${pill(d.sit)}${F.mudou && antes(d) ? `<br><span class="muted">${esc(antes(d))}</span>` : ""}</td><td>${d.emissao ? fBR(d.emissao) : "–"}</td>
        <td class="quebra">${d.retorno ? `${esc(d.retorno.charAt(0) + d.retorno.slice(1).toLowerCase())}${d.dataRet ? `<br><span class="muted">${fBR(d.dataRet)}</span>` : ""}` : "–"}</td></tr>`).join("") || `<tr><td colspan="7" class="muted">Nenhum documento com esses filtros.</td></tr>`) + "</tbody>";
    $("#pjMais").hidden = v.length === R.length; $("#pjMais").textContent = `Ver os ${n0(R.length)}`;
    document.querySelectorAll("#pjKpis [data-sit]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.sit === F.sit));
  };
  const filtrar = (o) => { Object.assign(F, o, { tudo: false }); $("#pjSit").value = F.sit; lista(); };
  document.querySelectorAll("#pjKpis [data-sit]").forEach((b) => (b.onclick = () => { filtrar({ sit: b.dataset.sit }); $("#pjListaCard").scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }));
  $("#pjSit").onchange = (e) => filtrar({ sit: e.target.value });
  $("#pjDiscSel").onchange = (e) => filtrar({ disc: e.target.value });
  $("#pjBusca").oninput = (e) => filtrar({ busca: e.target.value });
  $("#pjMudou").onclick = () => { filtrar({ mudou: !F.mudou }); $("#pjMudou").setAttribute("aria-pressed", F.mudou); };
  $("#pjMais").onclick = () => { F.tudo = true; lista(); };
  lista();
}
