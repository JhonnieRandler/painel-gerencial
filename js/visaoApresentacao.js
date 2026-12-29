/* Aba Apresentação: escolhe os modelos de curva e gera o PowerPoint (js/apresentacao.js).
   Prontos (js/modelos.js) + salvos em gerencial/painel/modelos/lista: só administrador grava, todos com acesso usam.
   Quem só lê também monta modelos, que valem até fechar a página. */
import { garantirFonte } from "./recorte.js";
import { PRONTOS, calcular, nomesDe } from "./modelos.js";
import { baixarPptx } from "./apresentacao.js";
import { limitesSemana } from "./p6.js";
import { $, esc, fP, fPP, fData, fDataC } from "./util.js";

const V = { G: null, F: null, salvos: [], meus: [], fora: new Set(), numeros: new Map(), edita: null };   // fora: desmarcados
const podeSalvar = () => !!document.body.dataset.edita;
const todos = () => [...PRONTOS, ...V.salvos, ...V.meus];

export async function abrirApresentacao({ G }) {
  V.G = G;
  $("#apGerar").onclick = gerar; $("#apNovo").onclick = () => editar(null);
  $("#apForm").onsubmit = (e) => { e.preventDefault(); salvar(); }; $("#apCancelar").onclick = () => $("#apDlg").close();
  $("#apArvore").onchange = (e) => marcarAbaixo(e.target);
  if (!V.F) $("#apLista").innerHTML = `<p class="muted">Carregando o cronograma…</p>`;
  try {
    const [F, doc] = await Promise.all([garantirFonte(), G.lerDocumento("modelos", "lista")]);
    if (F !== V.F) V.numeros.clear();
    V.F = F; V.salvos = doc?.modelos || [];
  } catch (e) {
    console.error(e); $("#apLista").innerHTML = `<div class="info aviso">Não foi possível carregar: ${esc(e.message || e)}. <button class="btn sec sm">Tentar de novo</button></div>`;
    $("#apLista button").onclick = () => abrirApresentacao({ G }); return;
  }
  $("#apGerar").disabled = $("#apNovo").disabled = !V.F;
  if (!V.F) { $("#apLista").innerHTML = `<div class="info">Nenhum cronograma publicado ainda.</div>`; return; }
  const [a, b] = limitesSemana(V.F.s0 + 7 * V.F.ref);
  $("#apSemana").textContent = `Semana ${V.F.ref + 1} · ${fDataC(a)} a ${fData(b)} (última publicada)`;
  desenhar();
}

const numerosDe = (m) => { if (!V.numeros.has(m.id)) V.numeros.set(m.id, calcular(V.F, m)); return V.numeros.get(m.id); };

function desenhar() {
  $("#apLista").innerHTML = todos().map((m) => {
    const n = numerosDe(m), meu = V.meus.includes(m), mexe = meu || (V.salvos.includes(m) && podeSalvar());
    const oque = [m.grupos.length ? m.grupos.map((g) => g.at(-1)).join(" + ") : "Contrato inteiro", m.criticas && "só críticas", meu && "só nesta página"].filter(Boolean).join(" · ");
    return `<div class="ap-l${n.erro ? " erro-l" : ""}"><label><input type="checkbox" data-m="${esc(m.id)}"${n.erro ? " disabled" : V.fora.has(m.id) ? "" : " checked"}>
      <span><b>${esc(m.nome)}</b><span class="muted">${esc(oque)}</span>${n.erro ? `<span class="erro">Fora da apresentação: ${esc(n.erro)}.</span>` : ""}</span></label>
      ${n.erro ? "" : `<span class="ap-n">${fP(n.acReal)} <span class="muted">de ${fP(n.acPrev)}</span> <b class="${n.acReal - n.acPrev < -5e-5 ? "neg" : "pos"}">${fPP(n.acReal - n.acPrev)}</b></span>`}
      ${mexe ? `<span class="ap-b"><button class="btn sec sm" data-ed="${esc(m.id)}">Editar</button><button class="btn sec sm" data-ex="${esc(m.id)}">Excluir</button></span>` : ""}</div>`;
  }).join("");
  const achar = (id) => todos().find((m) => m.id === id);
  $("#apLista").querySelectorAll("[data-m]").forEach((i) => (i.onchange = () => { i.checked ? V.fora.delete(i.dataset.m) : V.fora.add(i.dataset.m); contar(); }));
  $("#apLista").querySelectorAll("[data-ed]").forEach((b) => (b.onclick = () => editar(achar(b.dataset.ed))));
  $("#apLista").querySelectorAll("[data-ex]").forEach((b) => (b.onclick = () => excluir(achar(b.dataset.ex), b)));
  contar();
}
const escolhidos = () => todos().filter((m) => !V.fora.has(m.id) && !numerosDe(m).erro);
function contar() {
  const n = escolhidos().length;
  $("#apGerar").disabled = !n; $("#apConta").textContent = n ? `${n} ${n === 1 ? "curva" : "curvas"} · ${1 + 2 * n} slides com a capa` : "Marque ao menos uma curva.";
}

async function gerar() {
  const b = $("#apGerar"), msg = $("#apMsg"); b.disabled = true; msg.className = "muted"; msg.textContent = "Gerando…";
  try { await baixarPptx(V.F, escolhidos().map(numerosDe), { documento: $("#apDoc").value.trim() }); msg.textContent = "Pronto: o arquivo foi para os downloads."; }
  catch (e) { console.error(e); msg.className = "erro"; msg.textContent = "Não foi possível gerar: " + (e.message || e); }
  contar();
}

/* ---------- criar e editar ---------- */
function editar(m) {
  V.edita = m; const F = V.F, marcados = new Set((m?.grupos || []).map((g) => g.join(" > ")));
  const no = (p) => {
    const n = F.nos.get(p), linha = `<label><input type="checkbox" data-p="${esc(p)}"${marcados.has(nomesDe(F, p).join(" > ")) ? " checked" : ""}><span>${esc(n.nome)} <span class="muted">${fP(n.peso / F.total)}</span></span></label>`;
    return n.filhos.length ? `<details><summary>${linha}</summary>${n.filhos.map(no).join("")}</details>` : `<div class="ap-fim-no">${linha}</div>`;
  };
  $("#apArvore").innerHTML = F.nos.get("").filhos.map(no).join("");
  $("#apArvore").querySelectorAll("input:checked").forEach((i) => { marcarAbaixo(i); for (let d = i.closest("details")?.parentElement.closest("details"); d; d = d.parentElement.closest("details")) d.open = true; });
  $("#apNome").value = m?.nome || ""; $("#apCrit").checked = !!m?.criticas; $("#apErro").textContent = "";
  $("#apTit").textContent = m ? "Editar modelo" : "Novo modelo de curva";
  $("#apSalvar").textContent = podeSalvar() ? "Salvar para todos" : "Usar nesta apresentação";
  $("#apDlg").showModal();
}
/** Grupo marcado já leva tudo o que está dentro dele. */
function marcarAbaixo(i) {
  if (!i.closest("summary")) return;
  i.closest("details").querySelectorAll(":scope > :not(summary) input").forEach((x) => { x.checked = x.disabled = i.checked; });
}

/** Lê a lista de novo antes de gravar, para não desfazer o que outro administrador salvou. */
async function gravar(mudar) {
  const lista = mudar((await V.G.lerDocumento("modelos", "lista"))?.modelos || []);
  await V.G.publicarDocumento("modelos", "lista", { modelos: lista }, { chave: "modelos", resumo: { n: lista.length } });
  V.salvos = lista;
}

async function salvar() {
  const nome = $("#apNome").value.trim(), erro = (t) => ($("#apErro").textContent = t);
  const grupos = [...$("#apArvore").querySelectorAll("input:checked:not(:disabled)")].map((i) => nomesDe(V.F, i.dataset.p));
  const ant = V.edita, m = { id: ant?.id || "m" + Date.now().toString(36), nome, grupos, criticas: $("#apCrit").checked };
  if (!nome) return erro("Dê um nome ao modelo.");
  if (todos().some((x) => x.id !== m.id && x.nome.toLowerCase() === nome.toLowerCase())) return erro("Já existe um modelo com esse nome.");
  const n = calcular(V.F, m); if (n.erro) return erro(`Não dá para usar: ${n.erro}.`);
  const troca = (l) => (l.some((x) => x.id === m.id) ? l.map((x) => (x.id === m.id ? m : x)) : [...l, m]), b = $("#apSalvar");
  b.disabled = true;
  try { if (podeSalvar()) await gravar(troca); else V.meus = troca(V.meus); }
  catch (e) { console.error(e); return erro("Não foi possível salvar: " + (e.message || e)); }
  finally { b.disabled = false; }
  V.numeros.delete(m.id); V.fora.delete(m.id); $("#apDlg").close(); desenhar();
}

async function excluir(m, b) {
  if (!confirm(`Excluir o modelo "${m.nome}"${V.salvos.includes(m) ? " para todos" : ""}?`)) return;
  b.disabled = true;
  try { if (V.meus.includes(m)) V.meus = V.meus.filter((x) => x !== m); else await gravar((l) => l.filter((x) => x.id !== m.id)); }
  catch (e) { alert("Não foi possível excluir: " + (e.message || e)); }
  desenhar();
}
