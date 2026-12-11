/* Modo de teste (só em localhost, com ?teste na URL): mesma interface de firebase/gerencial.js, mas tudo
   fica na memória da aba — nada vai para o Firebase. Serve para conferir telas e cálculos antes de publicar. */
const M = { indice: null, retratos: new Map(), cron: null };
export const definirAutor = () => {};
export const lerIndice = async () => (M.indice ? structuredClone(M.indice) : null);
export const lerRetrato = async (c) => (M.retratos.has(c) ? JSON.parse(M.retratos.get(c)) : null);
export const lerCronograma = async () => (M.cron ? JSON.parse(M.cron) : null);
export async function publicarSemana({ cron, retrato }, progresso = () => {}) {
  progresso("Gravando (memória)…");
  M.cron = JSON.stringify(cron);
  M.retratos.set(retrato.corte, JSON.stringify(retrato));
  const k = retrato.kpis;
  M.indice = { ultimo: [...M.retratos.keys()].sort().pop(), semanas: { ...(M.indice?.semanas || {}),
    [retrato.corte]: { semana: retrato.semana, lbAcum: k.lbAcum, realAcum: k.realAcum, desvAcum: k.desvAcum, spi: k.spi, projeto: retrato.projeto.id, por: "teste" } } };
  progresso("Publicado (memória).");
}
export async function removerRetrato(c) {
  M.retratos.delete(c);
  if (M.indice) { delete M.indice.semanas[c]; M.indice.ultimo = [...M.retratos.keys()].sort().pop() || null; }
}
