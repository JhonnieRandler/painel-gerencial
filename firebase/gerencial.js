/* Dados do Painel Gerencial no Firestore — coleção própria "gerencial", fora de "controles", para que
   nenhuma regra dos outros controles (leitura pública, editores) se aplique a ela. Só administradores
   leem e gravam (ver controles/firebase/firestore.rules).

   gerencial/painel                          índice: última semana publicada e um resumo de cada semana
     retratos/{aaaa-mm-dd}                   RETRATO da semana (data de corte): KPIs, curvas por EAP, marcos,
                                             impacto no desvio — guardado para sempre (~150 KB cada)
     cronograma/meta                         cronograma VIGENTE: projeto, EAP, recursos e a lista de partes
     cronograma/{parte}                      atividades e quantidades semanais (previsto, real, tendência)
                                             em partes de até ~600 KB — substituído a cada semana
     programacoes/{aaaa-mm-dd}               programação semanal (início do período W0): itens da semana e
                                             das duas seguintes, Concluída S/N, causas — e o PPC no índice
     medicoes/{aaaa-mm}                      boletim de medição (competência): quadro de faturamento e CAPEX
     fotos/{aaaa-mm-dd}                      registro fotográfico do A3: 3 fotos reduzidas (data de corte)
     efetivo/apropriacao                     apropriação diária (só contagens por dia/categoria/função) — substituída
     efetivo/histograma                      histograma previsto da proposta — substituído quando mudar
     projetos/{revNN}                        controle de projetos da Engenharia, um por revisão da planilha: documentos e situação
     publicacoes/{auto}                      histórico: quem publicou, quando, quais arquivos

   Fora daqui, a cada semana publicada: controles/cronograma/cronograma/atividades — datas e peso (ponderador) de
   todas as atividades, para os controles (js/recortes.js).

   E, da revisão mais nova do controle de projetos: controles/cronograma/cronograma/projetos — revisão e situação de cada desenho,
   para o aviso de revisão nova nos controles (controles/js/projetos.js); e controles/premoldados/projetos/cores e
   controles/estacas/projetos/cores —
   quem tem acesso aprovado: só a cor de cada tipo de peça ou estaca na planta.

   Os dados vão como texto JSON no campo "dados": o Firestore não aceita listas dentro de listas, e
   assim cada parte é um documento só (uma leitura). */
import { db } from "../../controles/firebase/firebase-init.js";
import {
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, collection, serverTimestamp, writeBatch, deleteField, FieldPath,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { resumoProgramacao } from "../js/programacao.js";
import { cronogramaComum } from "../js/recortes.js";
import { projetosComum } from "../js/projetos.js";

const RAIZ = ["gerencial", "painel"];
const refIndice = () => doc(db, ...RAIZ);
const refRetrato = (corte) => doc(db, ...RAIZ, "retratos", corte);
const colCron = () => collection(db, ...RAIZ, "cronograma");
const refCron = (id) => doc(db, ...RAIZ, "cronograma", id);
const refProg = (inicio) => doc(db, ...RAIZ, "programacoes", inicio);
const refComum = () => doc(db, "controles", "cronograma", "cronograma", "atividades");   // cronograma comum dos controles
const refProjetos = () => doc(db, "controles", "cronograma", "cronograma", "projetos");   // resumo dos projetos para os controles
const refCores = (id) => doc(db, "controles", id, "projetos", "cores"), COM_CORES = ["premoldados", "estacas"];
const TAM_PARTE = 600_000;                  // caracteres por parte (o limite do documento é 1 MiB)

let AUTOR = null;
export const definirAutor = (e) => { AUTOR = e || null; };

/** Índice {ultimo, semanas: {corte: {semana, lbAcum, realAcum, ...}}} ou null. */
export async function lerIndice() {
  const d = await getDoc(refIndice());
  return d.exists() ? d.data() : null;
}

/** Retrato de uma data de corte (objeto) ou null. */
export async function lerRetrato(corte) {
  const d = await getDoc(refRetrato(corte));
  return d.exists() ? JSON.parse(d.data().dados) : null;
}

/** Cronograma vigente completo (remonta as partes) ou null. */
export async function lerCronograma() {
  let meta, partes;
  for (let i = 0; i < 2; i++) {       // de novo se publicaram no meio da leitura (as partes antigas são apagadas)
    const m = await getDoc(refCron("meta"));
    if (!m.exists()) return null;
    meta = JSON.parse(m.data().dados);
    partes = await Promise.all(meta.partes.map((p) => getDoc(refCron(p.id))));
    if (partes.every((p) => p.exists())) break;
  }
  if (!partes.every((p) => p.exists())) throw new Error("cronograma vigente incompleto no banco: publique a semana de novo");
  const txt = {};
  meta.partes.forEach((p, i) => { txt[p.campo] = (txt[p.campo] || "") + partes[i].data().dados; });
  const cron = { ...meta.cron, ativ: JSON.parse(txt.ativ), q: {} };
  for (const k of ["prev", "real", "tend"]) cron.q[k] = JSON.parse(txt["q." + k]);
  if (txt["qm.prev"]) { cron.qm = {}; for (const k of ["prev", "real", "tend"]) cron.qm[k] = JSON.parse(txt["qm." + k] || "[]"); }
  return cron;
}

/** Fatia um texto em partes de até TAM_PARTE caracteres. */
const fatiar = (s) => { const out = []; for (let i = 0; i < s.length; i += TAM_PARTE) out.push(s.slice(i, i + TAM_PARTE)); return out.length ? out : [""]; };

/**
 * Publica a semana: grava o cronograma vigente (substituindo o anterior), o retrato da data de corte e
 * atualiza o índice. Semana anterior à última publicada: só o retrato e o índice; o vigente continua o mais novo.
 * `progresso(msg)` recebe mensagens de andamento.
 */
export async function publicarSemana({ cron, retrato, arquivos }, progresso = () => {}) {
  const corte = retrato.corte, ultimo = (await lerIndice())?.ultimo || "", maisNova = corte >= ultimo;
  const v = Date.now();               // versão das partes: nomes novos, para não misturar com as que estão em uso
  const { ativ, q, qm, diario, ...resto } = cron;
  const blocos = [["ativ", JSON.stringify(ativ)], ["q.prev", JSON.stringify(q.prev)], ["q.real", JSON.stringify(q.real)], ["q.tend", JSON.stringify(q.tend)]];
  if (qm) for (const k of ["prev", "real", "tend"]) blocos.push(["qm." + k, JSON.stringify(qm[k])]);
  const partes = [];
  for (const [campo, s] of blocos) fatiar(s).forEach((txt, i) => partes.push({ id: `${v}_${campo.replace(".", "-")}-${i}`, campo, txt }));

  // 1) partes do cronograma (uma por gravação: cada uma tem até ~600 KB)
  if (maisNova) for (let i = 0; i < partes.length; i++) {
    progresso(`Gravando o cronograma (${i + 1}/${partes.length})…`);
    await setDoc(refCron(partes[i].id), { dados: partes[i].txt });
  }
  // 2) o resto numa gravação só (ou entra tudo, ou nada): meta, que aponta para as partes novas; cronograma comum dos
  //    controles (datas e pesos de todas as atividades, sem nomes; cada controle filtra pelos seus IDs); retrato e índice
  progresso("Gravando o retrato da semana e o índice…");
  const b = writeBatch(db), quem = { corte, por: AUTOR, em: serverTimestamp() }, k = retrato.kpis;
  if (maisNova) {
    b.set(refCron("meta"), { dados: JSON.stringify({ cron: resto, partes: partes.map(({ id, campo }) => ({ id, campo })) }), ...quem });
    b.set(refComum(), { dados: JSON.stringify(await comumDe(cron)), ...quem });
  }
  b.set(refRetrato(corte), { dados: JSON.stringify(retrato), semana: retrato.semana, ...quem });
  b.set(refIndice(), {
    ultimo: maisNova ? corte : ultimo,
    semanas: { [corte]: { semana: retrato.semana, lbAcum: k.lbAcum, realAcum: k.realAcum, desvAcum: k.desvAcum, spi: k.spi, projeto: retrato.projeto.id, por: AUTOR } },
    atualizado_em: serverTimestamp(),
  }, { merge: true });
  b.set(doc(collection(db, ...RAIZ, "publicacoes")), { semana: retrato.semana, arquivos: arquivos || [], ...quem });
  await b.commit();
  // 3) apaga as partes de versões anteriores (e as que sobraram de uma publicação interrompida)
  if (maisNova) {
    const velhas = (await getDocs(colCron())).docs.filter((d) => d.id !== "meta" && (parseInt(d.id) || 0) < v);
    const l = writeBatch(db); velhas.forEach((d) => l.delete(d.ref)); await l.commit();
  }
  progresso("Publicado.");
}

/** Cronograma comum dos controles (js/recortes.js), substituído a cada semana. */
async function comumDe(cron) {
  const C = cronogramaComum(cron);
  if (!C.cp) {   // semana sem o arquivo do previsto: mantém as curvas da linha de base já publicadas
    const ant = await getDoc(refComum());
    try { C.cp = ant.exists() ? JSON.parse(ant.data().dados).cp || null : null; } catch (e) { C.cp = null; }
  }
  return C;
}

/** Remove o retrato de uma semana (não mexe no cronograma vigente nem nas programações). */
export async function removerRetrato(corte) {
  await deleteDoc(refRetrato(corte));
  const ind = await lerIndice();
  if (!ind?.semanas?.[corte]) return;
  const ultimo = Object.keys(ind.semanas).filter((c) => c !== corte).sort().pop() || null;
  await updateDoc(refIndice(), new FieldPath("semanas", corte), deleteField(), "ultimo", ultimo, "atualizado_em", serverTimestamp());
}

/** Programação semanal pelo início do período (objeto) ou null. */
export async function lerProgramacao(inicio) {
  const d = await getDoc(refProg(inicio));
  return d.exists() ? JSON.parse(d.data().dados) : null;
}

/** Grava (ou substitui) a programação do período e o resumo dela no índice. */
export async function publicarProgramacao(prog, arquivo) {
  await setDoc(refProg(prog.inicio), { dados: JSON.stringify(prog), inicio: prog.inicio, numero: prog.numero, por: AUTOR, em: serverTimestamp() });
  await setDoc(refIndice(), { programacoes: { [prog.inicio]: { ...resumoProgramacao(prog), por: AUTOR } }, atualizado_em: serverTimestamp() }, { merge: true });
  await addDoc(collection(db, ...RAIZ, "publicacoes"), { programacao: prog.inicio, arquivos: arquivo ? [arquivo] : [], por: AUTOR, em: serverTimestamp() });
}

/** Documento JSON genérico (medicoes/{competência}, efetivo/apropriacao, efetivo/histograma) ou null. */
export async function lerDocumento(colecao, id) {
  const d = await getDoc(doc(db, ...RAIZ, colecao, id));
  return d.exists() ? JSON.parse(d.data().dados) : null;
}

/** Grava um documento JSON e o resumo dele no índice: indice[chave] (= resumo) ou indice[chave][sub] (= resumo). */
export async function publicarDocumento(colecao, id, obj, { chave, sub = null, resumo }, arquivo) {
  const dados = JSON.stringify(obj);
  if (dados.length > 900_000) throw new Error(`${colecao}/${id}: ${Math.round(dados.length / 1024)} KB passa do limite do documento`);
  await setDoc(doc(db, ...RAIZ, colecao, id), { dados, por: AUTOR, em: serverTimestamp() });
  const r = { ...resumo, por: AUTOR };
  await setDoc(refIndice(), { [chave]: sub ? { [sub]: r } : r, atualizado_em: serverTimestamp() }, { merge: true });
  await addDoc(collection(db, ...RAIZ, "publicacoes"), { documento: `${colecao}/${id}`, arquivos: arquivo ? [arquivo] : [], por: AUTOR, em: serverTimestamp() });
}

const idRev = (num) => "rev" + num;
/** O que os outros controles leem, sempre da revisão mais nova: [documento, cores] ou null (nenhuma publicada). */
function comum(b, vale) {
  if (!vale) { b.delete(refProjetos()); COM_CORES.forEach((id) => b.delete(refCores(id))); return; }
  b.set(refProjetos(), { dados: JSON.stringify(projetosComum(vale[0])), por: AUTOR, em: serverTimestamp() });
  for (const id of COM_CORES) b.set(refCores(id), { cores: vale[1][id], num: vale[0].num, atualizado_em: serverTimestamp() });      // lido por quem não é da gestão: sem o autor
}
/** Controle de projetos: grava tudo numa operação só (ou entra inteiro, ou nada). cores = null: revisão antiga, só histórico. */
export async function publicarProjetos(obj, resumo, cores, arquivo) {
  const b = writeBatch(db), id = idRev(obj.num);
  b.set(doc(db, ...RAIZ, "projetos", id), { dados: JSON.stringify(obj), por: AUTOR, em: serverTimestamp() });
  b.set(refIndice(), { projetos: { [id]: { ...resumo, por: AUTOR } }, atualizado_em: serverTimestamp() }, { merge: true });
  if (cores) comum(b, [obj, cores]);
  b.set(doc(collection(db, ...RAIZ, "publicacoes")), { documento: `projetos/${id}`, arquivos: arquivo ? [arquivo] : [], por: AUTOR, em: serverTimestamp() });
  await b.commit();
}
/** Remove uma revisão. Se era a mais nova, os controles passam a usar `vale` ([documento, cores] da anterior, ou null se não sobrou). */
export async function removerProjetos(num, eraNova, vale) {
  const b = writeBatch(db);
  b.delete(doc(db, ...RAIZ, "projetos", idRev(num)));
  b.update(refIndice(), new FieldPath("projetos", idRev(num)), deleteField(), "atualizado_em", serverTimestamp());
  if (eraNova) comum(b, vale);
  await b.commit();
}

/** Remove um documento e o resumo dele no índice. */
export async function removerDocumento(colecao, id, { chave, sub = null }) {
  await deleteDoc(doc(db, ...RAIZ, colecao, id));
  await updateDoc(refIndice(), sub ? new FieldPath(chave, sub) : new FieldPath(chave), deleteField(), "atualizado_em", serverTimestamp());
}

/** Remove a programação de um período. */
export async function removerProgramacao(inicio) {
  await deleteDoc(refProg(inicio));
  await updateDoc(refIndice(), new FieldPath("programacoes", inicio), deleteField(), "atualizado_em", serverTimestamp());
}
