/* Aba Apresentação: escolhe os modelos de curva e gera o PowerPoint (js/apresentacao.js).
   A lista começa com os prontos (js/modelos.js); na primeira mudança ela é gravada inteira em gerencial/painel/modelos/lista
   (completa: true), então os prontos também podem ser editados e excluídos. Só administrador grava, todos com acesso usam.
   Quem só lê também cria, edita e tira curvas, mas isso vale até fechar a página. */
import { garantirFonte } from "./recorte.js";
import { PRONTOS, calcular, mudaram, naSemana, nomesDe, resolver } from "./modelos.js";
import { MARCOS_PAG, RODAPE, TITULO, baixarPptx, paginasFeitas, paginasProg, subtituloPadrao } from "./apresentacao.js";
import { limitesSemana } from "./p6.js";
import { progEncerrada } from "./programacao.js";
import { $, esc, fBR, fP, fPP, fData, fDataC } from "./util.js";

const V = { G: null, F: null, lista: [], minha: false, fora: new Set(), numeros: new Map(), edita: null };   // fora: desmarcados; minha: quem só lê mudou a lista
const podeSalvar = () => !!document.body.dataset.edita;
/** Lista gravada. Sem "completa" (gravada antes de os prontos serem editáveis), os prontos vêm na frente. */
const listaDe = (doc) => (doc?.completa ? doc.modelos : [...new Map([...PRONTOS, ...(doc?.modelos || [])].map((m) => [m.id, m])).values()]);
const pronta = (m) => JSON.stringify(m) === JSON.stringify(PRONTOS.find((p) => p.id === m.id));

const EXTRAS = [["avancos", "Avanços e desvios", "resumo das curvas marcadas", 1], ["prazos", "Prazos", "marcos do contrato e desvio em dias"], ["recursos", "Mão de obra", "histogramas direta e indireta", 2],
  ["ppc", "PPC", "até a semana que se encerrou, e o que foi ou não concluído nela"], ["prog", "Programação semanal", "atividades e dias da semana que se abre"]];
/** PPC até a semana que se encerrou no corte (12 no máximo); vazio enquanto ela não estiver apurada. */
function semanasPpc() {
  const ps = V.indice?.programacoes || {}, ant = V.corte && progEncerrada(Object.keys(ps), V.corte);
  if (!ant || ps[ant].ppc == null) return [];
  return Object.entries(ps).map(([inicio, p]) => ({ inicio, ...p })).filter((p) => p.ppc != null && p.inicio <= ant).sort((a, b) => a.fim.localeCompare(b.fim)).slice(-12);
}
/** Por que o PPC não pode entrar. */
function faltaPpc() {
  const ps = V.indice?.programacoes || {}, ant = V.corte && progEncerrada(Object.keys(ps), V.corte);
  return ant ? `falta apurar o PPC da semana que se encerrou (${fBR(ant)} a ${fBR(ps[ant].fim)}), na aba Programação` : "falta publicar a programação da semana que se encerrou";
}
/** Slides de cada extra; o que depende dos dados é contado aqui. */
const slidesDe = (id) => ({ prazos: () => Math.ceil(marcosEscolhidos().length / MARCOS_PAG), ppc: () => 1 + (V.apurada ? paginasFeitas(V.apurada) : 0), prog: () => paginasProg(V.c.prog.semana).length }[id]?.() ?? EXTRAS.find((e) => e[0] === id)[3]);

// rodapé e marcos escolhidos ficam guardados neste aparelho: a apresentação sai toda semana
const PREF = "gerencial-apresentacao";
const pref = () => { try { return JSON.parse(localStorage.getItem(PREF)) || {}; } catch { return {}; } };
const guardar = (x) => { try { localStorage.setItem(PREF, JSON.stringify({ ...pref(), ...x })); } catch { /* sem espaço ou bloqueado: só não lembra */ } };
const marcosEscolhidos = () => { const q = new Set([...$("#apMarcos").querySelectorAll("input:checked")].map((i) => i.value)); return (V.c?.r.marcos || []).filter((m) => q.has(String(m.id))); };

/** Árvore de WBS: marcar um grupo marca tudo dentro dele, e dá para desmarcar um por um depois. A caixa do grupo fica cheia com todos e com traço em parte deles. */
function marcarNaArvore(arv, i) {
  const itens = (d) => [...d.querySelectorAll(":not(summary) > label > input")];
  if (i?.closest("summary")) itens(i.closest("details")).forEach((x) => (x.checked = i.checked));
  arv.querySelectorAll("details").forEach((d) => {
    const g = d.querySelector("summary input"), xs = itens(d), k = xs.filter((x) => x.checked).length, conta = d.querySelector("summary [data-n]");
    g.checked = k === xs.length; g.indeterminate = k > 0 && k < xs.length; if (conta) conta.textContent = `${k} de ${xs.length}`;
  });
}
/** Os marcados sem repetir: grupo cheio vale por tudo o que está dentro dele. */
const marcadosNaArvore = (arv) => [...arv.querySelectorAll("input:checked")].filter((i) => !(i.closest("summary") ? i.closest("details").parentElement : i).closest("details")?.querySelector("summary input").checked);

/** corte: a semana escolhida no topo; dados(): o que vai nos slides extras dela. */
export async function abrirApresentacao({ G, indice, corte, dados }) {
  const pedido = (V.pedido = {});                         // trocaram de semana no meio: vale a última
  V.G = G; V.indice = indice; V.corte = corte; $("#apGerar").disabled = true;
  $("#apProntas").onclick = restaurar;
  $("#apGerar").onclick = gerar; $("#apNovo").onclick = () => editar(null);
  $("#apForm").onsubmit = (e) => { e.preventDefault(); salvar(); }; $("#apCancelar").onclick = () => $("#apDlg").close();
  $("#apArvore").onchange = (e) => marcarNaArvore($("#apArvore"), e.target);
  if (!V.F) $("#apLista").innerHTML = `<p class="muted">Carregando o cronograma…</p>`;
  try {
    const ult = semanasPpc().at(-1);
    const [F, doc, c, apur] = await Promise.all([garantirFonte(), G.lerDocumento("modelos", "lista"), corte ? dados() : null, ult && G.lerProgramacao(ult.inicio)]);
    if (V.pedido !== pedido) return;
    V.c = c; V.apurada = apur?.semana || null;
    const Fs = F && corte ? naSemana(F, corte) : F; if (Fs !== V.F) V.numeros.clear();
    V.F = Fs; V.antiga = Fs !== F; if (!V.minha) V.lista = listaDe(doc);
  } catch (e) {
    if (V.pedido !== pedido) return;
    console.error(e); $("#apLista").innerHTML = `<div class="info aviso">Não foi possível carregar: ${esc(e.message || e)}. <button class="btn sec sm">Tentar de novo</button></div>`;
    $("#apLista button").onclick = () => abrirApresentacao({ G, indice, corte, dados }); return;
  }
  $("#apGerar").disabled = $("#apNovo").disabled = !V.F;
  if (!V.F) { $("#apLista").innerHTML = `<div class="info">Nenhum cronograma publicado ainda.</div>`; return; }
  const [a, b] = limitesSemana(V.F.s0 + 7 * V.F.ref);
  $("#apSemana").textContent = `Semana ${V.F.ref + 1} · ${fDataC(a)} a ${fData(b)}${V.antiga ? "" : " (última publicada)"}`;
  const rev = V.antiga ? mudaram(V.F, V.c.r) : [];
  $("#apAntiga").hidden = !V.antiga;
  $("#apAntiga").innerHTML = `Semana antiga, recalculada pelo cronograma atual. As atividades críticas e a linha de tendência são as de hoje; só a Curva Geral traz a tendência da época.${rev.length ? `<br><b class="neg">O cronograma foi revisado depois desta semana:</b> os números podem diferir do que foi apresentado em ${esc(rev.join(", "))}.` : ""}`;
  if (!$("#apTitulo").value) { $("#apTitulo").value = TITULO; $("#apRod").value = pref().rodape ?? RODAPE; }
  if (!V.sub || $("#apSub").value === V.sub) $("#apSub").value = subtituloPadrao(V.F);      // o que foi escrito à mão fica
  V.sub = subtituloPadrao(V.F);
  $("#apRod").onchange = () => guardar({ rodape: $("#apRod").value.trim() });
  const marcos = V.c?.r.marcos || [], tem = { avancos: true, prazos: marcos.length > 0, recursos: !!V.c?.ef, ppc: semanasPpc().length > 0, prog: !!V.c?.prog?.semana && paginasProg(V.c.prog.semana).length > 0 };
  const chave = [V.c?.r.corte, V.c?.prog?.inicio, JSON.stringify(tem), faltaPpc()].join("|");
  if ($("#apExtras").dataset.chave !== chave) { $("#apExtras").dataset.chave = chave; $("#apExtras").innerHTML = EXTRAS.map(([id, nome, oque]) => `<label class="ap-ck"><input type="checkbox" value="${id}"${tem[id] ? " checked" : " disabled"}>
    <span>${nome} <span class="muted">${tem[id] ? oque : id === "ppc" ? faltaPpc() : "sem dados publicados"}</span></span></label>`).join("");
    const ja = pref().marcos, quais = new Set(ja && marcos.some((m) => ja.includes(String(m.id))) ? ja : (V.c?.marcos || []).map((m) => String(m.id)));
    $("#apMarcos").innerHTML = [...new Set(marcos.map((m) => m.grupo))].map((g) => `<details><summary><label><input type="checkbox"><span>${esc(g)} <span class="muted" data-n></span></span></label></summary>${marcos.filter((m) => m.grupo === g)
      .map((m) => `<div class="ap-fim-no"><label><input type="checkbox" value="${esc(String(m.id))}"${quais.has(String(m.id)) ? " checked" : ""}><span>${esc(m.nome)} <span class="muted">${fData(m.fim)}</span></span></label></div>`).join("")}</details>`).join("");
    marcarNaArvore($("#apMarcos")); }
  $("#apExtras").onchange = contar;
  $("#apMarcos").onchange = ({ target: i }) => {
    marcarNaArvore($("#apMarcos"), i); guardar({ marcos: marcosEscolhidos().map((m) => String(m.id)) }); contar(); };
  desenhar();
}

function numerosDe(m) {
  if (!V.numeros.has(m.id)) {
    const n = calcular(V.F, m);
    if (V.antiga && !m.grupos.length && !m.criticas && V.c.mensal) n.mensal = V.c.mensal;      // a curva do contrato publicada na época
    V.numeros.set(m.id, n);
  }
  return V.numeros.get(m.id);
}

function desenhar() {
  $("#apLista").innerHTML = V.lista.map((m) => {
    const n = numerosDe(m);
    const oque = [m.grupos.length ? m.grupos.map((g) => g.at(-1)).join(" + ") : "Contrato inteiro", m.criticas && "só críticas"].filter(Boolean).join(" · ");
    return `<div class="ap-l${n.erro ? " erro-l" : ""}"><label><input type="checkbox" data-m="${esc(m.id)}"${n.erro ? " disabled" : V.fora.has(m.id) ? "" : " checked"}>
      <span><b>${esc(m.nome)}</b><span class="muted">${esc(oque)}</span>${n.erro ? `<span class="erro">Fora da apresentação: ${esc(n.erro)}.</span>` : ""}</span></label>
      ${n.erro ? "" : `<span class="ap-n">${fP(n.acReal)} <span class="muted">de ${fP(n.acPrev)}</span> <b class="${n.acReal - n.acPrev < -5e-5 ? "neg" : "pos"}">${fPP(n.acReal - n.acPrev)}</b></span>`}
      <span class="ap-b"><button class="btn sec sm" data-ed="${esc(m.id)}" aria-label="Editar ${esc(m.nome)}">Editar</button><button class="btn sec sm" data-ex="${esc(m.id)}" aria-label="Excluir ${esc(m.nome)}">Excluir</button></span></div>`;
  }).join("") || `<p class="muted">Nenhuma curva na lista.</p>`;
  $("#apProntas").hidden = V.lista.filter(pronta).length === PRONTOS.length;
  $("#apAviso").hidden = !V.minha;
  const achar = (id) => V.lista.find((m) => m.id === id);
  $("#apLista").querySelectorAll("[data-m]").forEach((i) => (i.onchange = () => { i.checked ? V.fora.delete(i.dataset.m) : V.fora.add(i.dataset.m); contar(); }));
  $("#apLista").querySelectorAll("[data-ed]").forEach((b) => (b.onclick = () => editar(achar(b.dataset.ed))));
  $("#apLista").querySelectorAll("[data-ex]").forEach((b) => (b.onclick = () => excluir(achar(b.dataset.ex), b)));
  contar();
}
const escolhidos = () => V.lista.filter((m) => !V.fora.has(m.id) && !numerosDe(m).erro);
function contar() {
  const n = escolhidos().length, e = extrasMarcados(), s = 2 * n + e.reduce((a, i) => a + (i.value === "avancos" && !n ? 0 : slidesDe(i.value)), 0);
  const prazos = e.some((i) => i.value === "prazos"); $("#apMarcosCx").hidden = !prazos;
  $("#apMarcosN").textContent = `${marcosEscolhidos().length} de ${V.c?.r.marcos.length || 0}`;
  $("#apGerar").disabled = !s; $("#apConta").textContent = s ? `${n} ${n === 1 ? "curva" : "curvas"} · ${1 + s} slides com a capa` : "Marque ao menos uma curva ou um slide extra.";
}
const extrasMarcados = () => [...$("#apExtras").querySelectorAll("input:checked")];
function juntarExtras() {
  const q = new Set(extrasMarcados().map((i) => i.value)), c = V.c, marcos = q.has("prazos") ? marcosEscolhidos() : [];
  return { avancos: q.has("avancos"), marcos: marcos.length ? marcos : null, ef: q.has("recursos") ? c.ef : null, prog: q.has("prog") ? c.prog.semana : null, ...(q.has("ppc") ? { ppc: semanasPpc(), feitas: V.apurada } : {}) };
}

async function gerar() {
  const b = $("#apGerar"), msg = $("#apMsg"); b.disabled = true; msg.className = "muted"; msg.textContent = "Gerando…";
  try { await baixarPptx(V.F, escolhidos().map(numerosDe), { titulo: $("#apTitulo").value.trim() || TITULO, subtitulo: $("#apSub").value.trim(), documento: $("#apDoc").value.trim(), rodape: $("#apRod").value.trim(), extras: juntarExtras() }); msg.textContent = "Pronto: o arquivo foi para os downloads."; }
  catch (e) { console.error(e); msg.className = "erro"; msg.textContent = "Não foi possível gerar: " + (e.message || e); }
  contar();
}

/* ---------- criar e editar ---------- */
function editar(m) {
  V.edita = m; const F = V.F, { paths, faltam } = resolver(F, m || { grupos: [] }), marcados = new Set(paths);      // pelo mesmo caminho do cálculo: maiúsculas e acentos não importam
  const no = (p) => {
    const n = F.nos.get(p), linha = `<label><input type="checkbox" data-p="${esc(p)}"${marcados.has(p) ? " checked" : ""}><span>${esc(n.nome)} <span class="muted">${fP(n.peso / F.total)}</span></span></label>`;
    return n.filhos.length ? `<details><summary>${linha}</summary>${n.filhos.map(no).join("")}</details>` : `<div class="ap-fim-no">${linha}</div>`;
  };
  $("#apArvore").innerHTML = F.nos.get("").filhos.map(no).join("");
  $("#apArvore").querySelectorAll("input:checked").forEach((i) => { i.closest("summary")?.parentElement.querySelectorAll("input").forEach((x) => (x.checked = true)); for (let d = i.closest("details")?.parentElement.closest("details"); d; d = d.parentElement.closest("details")) d.open = true; });
  marcarNaArvore($("#apArvore"));
  $("#apNome").value = m?.nome || ""; $("#apCrit").checked = !!m?.criticas; $("#apErro").textContent = faltam.length ? `Não existe mais no cronograma: ${faltam.join(", ")}. Escolha os grupos de novo.` : "";
  $("#apTit").textContent = m ? "Editar modelo" : "Novo modelo de curva";
  $("#apSalvar").textContent = podeSalvar() ? "Salvar para todos" : "Usar nesta apresentação";
  $("#apDlg").showModal();
}
/** Aplica a mudança na lista. Administrador grava para todos (lê de novo antes, para não desfazer o que outro salvou); quem só lê muda a própria página. */
async function gravar(mudar) {
  if (!podeSalvar()) { V.lista = mudar(V.lista); V.minha = true; return; }
  const lista = mudar(listaDe(await V.G.lerDocumento("modelos", "lista")));
  await V.G.publicarDocumento("modelos", "lista", { completa: true, modelos: lista }, { chave: "modelos", resumo: { n: lista.length } });
  V.lista = lista;
}

async function salvar() {
  const nome = $("#apNome").value.trim(), erro = (t) => ($("#apErro").textContent = t);
  const grupos = marcadosNaArvore($("#apArvore")).map((i) => nomesDe(V.F, i.dataset.p));
  const ant = V.edita, m = { id: ant?.id || "m" + Date.now().toString(36), nome, grupos, criticas: $("#apCrit").checked };
  if (!nome) return erro("Dê um nome ao modelo.");
  if (V.lista.some((x) => x.id !== m.id && x.nome.toLowerCase() === nome.toLowerCase())) return erro("Já existe um modelo com esse nome.");
  const n = calcular(V.F, m); if (n.erro) return erro(`Não dá para usar: ${n.erro}.`);
  const troca = (l) => (l.some((x) => x.id === m.id) ? l.map((x) => (x.id === m.id ? m : x)) : [...l, m]), b = $("#apSalvar");
  b.disabled = true;
  try { await gravar(troca); }
  catch (e) { console.error(e); return erro("Não foi possível salvar: " + (e.message || e)); }
  finally { b.disabled = false; }
  V.numeros.delete(m.id); V.fora.delete(m.id); $("#apDlg").close(); desenhar();
}

async function excluir(m, b) {
  if (!confirm(`Excluir a curva "${m.nome}"${podeSalvar() ? " para todos" : " desta página"}?${PRONTOS.some((p) => p.id === m.id) ? ' Ela pode voltar pelo botão "Restaurar curvas prontas".' : ""}`)) return;
  b.disabled = true;
  try { await gravar((l) => l.filter((x) => x.id !== m.id)); }
  catch (e) { alert("Não foi possível excluir: " + (e.message || e)); }
  desenhar();
}

/** As curvas prontas voltam como eram, na frente; as criadas aqui ficam. */
async function restaurar() {
  if (!confirm("Restaurar as curvas prontas? As que foram editadas voltam ao original. As que vocês criaram continuam.")) return;
  const b = $("#apProntas"), ids = new Set(PRONTOS.map((p) => p.id)); b.disabled = true;
  try { await gravar((l) => [...PRONTOS, ...l.filter((m) => !ids.has(m.id))]); ids.forEach((i) => V.numeros.delete(i)); }
  catch (e) { alert("Não foi possível restaurar: " + (e.message || e)); }
  b.disabled = false; desenhar();
}
