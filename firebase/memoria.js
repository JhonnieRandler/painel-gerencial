/* Modo de teste (só em localhost, com ?teste na URL): mesma interface de firebase/gerencial.js, mas tudo
   fica na memória da aba — nada vai para o Firebase. Serve para conferir telas e cálculos antes de publicar. */
import { resumoProgramacao } from "../js/programacao.js";
const M = { indice: null, retratos: new Map(), cron: null, progs: new Map(), docs: new Map() };
export const definirAutor = () => {};
export const lerIndice = async () => (M.indice ? structuredClone(M.indice) : null);
export const lerRetrato = async (c) => (M.retratos.has(c) ? JSON.parse(M.retratos.get(c)) : null);
export const lerCronograma = async () => (M.cron ? JSON.parse(M.cron) : null);
export async function publicarSemana({ cron, retrato }, progresso = () => {}) {
  progresso("Gravando (memória)…");
  if (retrato.corte >= (M.indice?.ultimo || "")) M.cron = JSON.stringify(cron);
  M.retratos.set(retrato.corte, JSON.stringify(retrato));
  const k = retrato.kpis;
  M.indice = { ...(M.indice || {}), ultimo: [...M.retratos.keys()].sort().pop(), semanas: { ...(M.indice?.semanas || {}),
    [retrato.corte]: { semana: retrato.semana, lbAcum: k.lbAcum, realAcum: k.realAcum, desvAcum: k.desvAcum, spi: k.spi, projeto: retrato.projeto.id, por: "teste" } } };
  progresso("Publicado (memória).");
}
export async function removerRetrato(c) {
  M.retratos.delete(c);
  if (M.indice) { delete M.indice.semanas[c]; M.indice.ultimo = [...M.retratos.keys()].sort().pop() || null; }
}
export const lerProgramacao = async (i) => (M.progs.has(i) ? JSON.parse(M.progs.get(i)) : null);
export async function publicarProgramacao(p) {
  M.progs.set(p.inicio, JSON.stringify(p));
  M.indice = { ...(M.indice || { ultimo: null, semanas: {} }) };
  M.indice.programacoes = { ...(M.indice.programacoes || {}), [p.inicio]: { ...resumoProgramacao(p), por: "teste" } };
}
export async function removerProgramacao(i) { M.progs.delete(i); if (M.indice?.programacoes) delete M.indice.programacoes[i]; }
export const lerDocumento = async (c, id) => (M.docs.has(c + "/" + id) ? JSON.parse(M.docs.get(c + "/" + id)) : null);
export async function publicarDocumento(c, id, obj, { chave, sub = null, resumo }) {
  M.docs.set(c + "/" + id, JSON.stringify(obj));
  M.indice = { ...(M.indice || { ultimo: null, semanas: {} }) };
  const r = { ...resumo, por: "teste" };
  M.indice[chave] = sub ? { ...(M.indice[chave] || {}), [sub]: r } : r;
}
export const COMUM = { num: null, cores: null };      // o que os outros controles leriam
export async function publicarProjetos(obj, resumo, cores) {
  await publicarDocumento("projetos", "rev" + obj.num, obj, { chave: "projetos", sub: "rev" + obj.num, resumo });
  if (cores) Object.assign(COMUM, { num: obj.num, cores });
}
export async function removerProjetos(num, eraNova, vale) {
  await removerDocumento("projetos", "rev" + num, { chave: "projetos", sub: "rev" + num });
  if (eraNova) Object.assign(COMUM, { num: vale?.[0].num ?? null, cores: vale?.[1] ?? null });
}
export async function removerDocumento(c, id, { chave, sub = null }) {
  M.docs.delete(c + "/" + id);
  if (sub) delete M.indice?.[chave]?.[sub]; else if (M.indice) delete M.indice[chave];
}
