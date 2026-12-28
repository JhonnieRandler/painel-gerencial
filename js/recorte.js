/* Recorte da EAP da aba Curvas — como o segmentador hierárquico do Power BI.
   A árvore tem todos os níveis do cronograma vigente; marcar um grupo marca os subníveis, e dá para combinar
   grupos soltos. "(Em branco)" (só quando pesa ao menos 0,01%) = atividades ligadas direto a um grupo que também
   tem subgrupos. Vale só para a aba Curvas; o resto (relatório A3, 4 meses, programação, financeiro, efetivo) é
   do contrato inteiro. A seleção fica guardada neste navegador. */
import { fonte } from "./curvas.js";
import { $, esc, fP } from "./util.js";

const CHAVE = "gerencial.recorte";
const R = { F: null, sel: new Set(), abertos: new Set([""]), busca: "", ouvintes: [], obterCron: null, carregando: null };

/** Cronograma vigente preparado (árvore e séries). Carrega uma vez. */
export async function garantirFonte() {
  if (R.F) return R.F;
  if (!R.carregando) R.carregando = R.obterCron().then((cron) => (R.F = cron ? fonte(cron) : null))
    .catch((e) => { R.carregando = null; throw e; });      // falhou: a próxima chamada tenta de novo
  return R.carregando;
}
export const fonteAtual = () => R.F;
export function esquecerFonte() { R.F = null; R.carregando = null; }

/** Chaves efetivas: os nós marcados cujo pai não está marcado ([] = contrato inteiro). */
export function efetivos() {
  if (!R.F) return [];
  const ef = [...R.sel].filter((p) => R.F.nos.has(p) && !R.sel.has(R.F.nos.get(p).pai));
  return ef.includes("") ? [] : ef;
}
export const ativo = () => efetivos().length > 0;

/** A atividade com este caminho da EAP está no recorte? (sem recorte: sempre) */
export function dentro(path) {
  const ef = efetivos(); if (!ef.length) return true;
  const s = new Set(ef), p = String(path ?? "");
  if (s.has(p + ",*")) return true;
  const partes = p ? p.split(",") : [];
  for (let i = 1; i <= partes.length; i++) if (s.has(partes.slice(0, i).join(","))) return true;
  return false;
}

/** Nome curto do recorte. */
export function nomeRecorte() {
  const ef = efetivos();
  if (!ef.length) return "Contrato";
  if (ef.length === 1) { const n = R.F.nos.get(ef[0]); return n.path.endsWith(",*") ? `${R.F.nos.get(n.pai).nome} (em branco)` : n.nome; }
  return `${ef.length} grupos combinados`;
}
/** Nomes de cada grupo do recorte (para o título do relatório). */
export const nomesRecorte = () => efetivos().map((p) => R.F.nos.get(p).nome);

export const aoMudar = (fn) => R.ouvintes.push(fn);
const avisar = () => { salvar(); atualizarBotao(); R.ouvintes.forEach((f) => f()); };
const salvar = () => { try { localStorage.setItem(CHAVE, JSON.stringify(efetivos())); } catch {} };

function descendentes(p, out = []) { out.push(p); for (const f of R.F.nos.get(p).filhos) descendentes(f, out); return out; }
function marcar(p, on) {
  for (const d of descendentes(p)) on ? R.sel.add(d) : R.sel.delete(d);
  for (let a = R.F.nos.get(p).pai; a != null; a = R.F.nos.get(a).pai) R.F.nos.get(a).filhos.every((x) => R.sel.has(x)) ? R.sel.add(a) : R.sel.delete(a);
}

function atualizarBotao() {
  const b = $("#btnRecorte"); if (!b) return;
  const on = ativo();
  b.classList.toggle("ativo", on);
  $("#recNome").textContent = nomeRecorte();
  b.title = on ? `Recorte: ${nomesRecorte().join(" + ")}` : "Recorte da EAP: contrato inteiro";
}

function desenharArvore() {
  const F = R.F, b = R.busca.trim().toLowerCase();
  let visiveis = null;                                   // com busca: quem casa e os ancestrais, tudo aberto
  if (b) {
    visiveis = new Set();
    for (const n of F.nos.values()) if (n.nome.toLowerCase().includes(b)) for (let p = n.path; p != null; p = F.nos.get(p).pai) visiveis.add(p);
  }
  const parcial = new Set();
  for (const p of R.sel) for (let a = F.nos.get(p)?.pai; a != null; a = F.nos.get(a).pai) if (!R.sel.has(a)) parcial.add(a);
  const html = [];
  const linha = (p) => {
    const n = F.nos.get(p);
    if (visiveis && !visiveis.has(p)) return;
    const aberto = !!visiveis || R.abertos.has(p), tem = n.filhos.length > 0, pc = n.peso / F.total;
    html.push(`<div class="no${R.sel.has(p) ? " on" : ""}" style="--n:${n.nivel}">
      <button class="seta" data-a="${esc(p)}" ${tem ? "" : "disabled tabindex=-1"} aria-label="${tem ? (aberto ? "Fechar " : "Abrir ") + esc(n.nome) : ""}">${tem ? (aberto ? "▾" : "▸") : ""}</button>
      <label title="${esc(n.nome)}"><input type="checkbox" data-p="${esc(p)}"${R.sel.has(p) ? " checked" : ""}${parcial.has(p) ? " data-parcial" : ""}><span class="nm${n.path.endsWith(",*") ? " branco" : ""}">${esc(p === "" ? "Contrato inteiro" : n.nome)}</span></label>
      <span class="pc">${fP(pc, pc >= 0.1 ? 1 : 2)}</span></div>`);
    if (tem && aberto) for (const f of n.filhos) linha(f);
  };
  linha("");
  const cont = $("#recArvore");
  cont.innerHTML = html.join("") || `<p class="muted">Nada encontrado.</p>`;
  cont.querySelectorAll("input[data-parcial]").forEach((i) => (i.indeterminate = true));
  cont.querySelectorAll("input[data-p]").forEach((i) => (i.onchange = () => {
    const p = i.dataset.p;
    if (p === "") R.sel.clear(); else marcar(p, i.checked);
    desenharArvore(); avisar();
  }));
  cont.querySelectorAll("button[data-a]").forEach((bt) => (bt.onclick = () => {
    const p = bt.dataset.a; R.abertos.has(p) ? R.abertos.delete(p) : R.abertos.add(p); desenharArvore();
  }));
  const ef = efetivos();
  $("#recInfo").textContent = ef.length ? `${ef.length} ${ef.length === 1 ? "grupo" : "grupos"} · ${fP(ef.reduce((s, p) => s + F.nos.get(p).peso, 0) / F.total)} do contrato` : "Nenhum marcado: contrato inteiro";
}

async function abrirPainel() {
  const pop = $("#recPop");
  if (!pop.hidden) return fecharPainel();
  pop.hidden = false; $("#btnRecorte").setAttribute("aria-expanded", "true");
  // cabe na tela: desloca para a esquerda se o botão estiver perto da borda direita
  pop.style.left = "0px";
  const r = pop.getBoundingClientRect(); if (r.right > innerWidth - 12) pop.style.left = (innerWidth - 12 - r.right) + "px";
  if (!R.F) { $("#recArvore").innerHTML = `<p class="muted">Carregando o cronograma…</p>`; await garantirFonte(); }
  if (!R.F) { $("#recArvore").innerHTML = `<p class="muted">Nenhum cronograma publicado.</p>`; return; }
  desenharArvore(); $("#recBusca").focus();
}
function fecharPainel() { $("#recPop").hidden = true; $("#btnRecorte").setAttribute("aria-expanded", "false"); }

/** Liga o botão do cabeçalho. obterCron(): Promise do cronograma vigente. Restaura o recorte salvo. */
export async function iniciarRecorte(obterCron) {
  R.obterCron = obterCron;
  $("#btnRecorte").onclick = abrirPainel;
  $("#recFechar").onclick = fecharPainel;
  $("#recBusca").oninput = (e) => { R.busca = e.target.value; desenharArvore(); };
  $("#recLimpar").onclick = () => { R.sel.clear(); desenharArvore(); avisar(); };
  $("#recAbrir").onclick = () => {
    const todos = [...R.F.nos.keys()].filter((p) => R.F.nos.get(p).filhos.length);
    R.abertos = R.abertos.size > 1 ? new Set([""]) : new Set(todos); desenharArvore();
  };
  document.addEventListener("pointerdown", (e) => { if (!$("#recPop").hidden && !e.target.closest("#recPop, #btnRecorte")) fecharPainel(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#recPop").hidden) { fecharPainel(); $("#btnRecorte").focus(); } });
  let salvo = [];
  try { salvo = JSON.parse(localStorage.getItem(CHAVE) || "[]"); } catch {}
  if (salvo.length && await garantirFonte()) for (const p of salvo) if (R.F.nos.has(p)) marcar(p, true);
  atualizarBotao();
}
