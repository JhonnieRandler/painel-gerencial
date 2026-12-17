/* Cronograma comum para os outros controles (mesmo banco): datas e peso de TODAS as atividades do P6,
   publicado a cada "Fechar semana" em controles/cronograma/cronograma/atividades (lê quem vê o cronograma).
   Cada controle pega só as atividades que conhece pelo Activity ID (fixo entre revisões) e deixa de importar
   extratos próprios. Sem nomes: só o que os controles usam.
   Peso de cada atividade = previsto total do recurso ponderador (RECURSO_PESO), em R$. */
import { RECURSO_PESO, diaParaISO } from "./p6.js";

// linha de base início/fim, tendência início/fim (real, se já aconteceu), peso, início/fim reais (1/0)
export const CAMPOS_COMUM = ["bi", "bf", "ti", "tf", "peso", "ri", "rf"];

/** {fonte, dataRef, campos, ativ: {id: [bi, bf, ti, tf, peso, ri, rf]}, cp, ct}
    cp / ct: curvas diárias do ponderador (previsto / tendência) por atividade, {id: [primeiroDiaISO, v0, v1, ...]} em
    pontos-base; avanço da atividade na data = soma dos valores até a data / soma de todos. A tendência já traz o
    realizado até a data de corte. */
export function cronogramaComum(cron) {
  const c = Object.fromEntries(cron.campos.map((k, i) => [k, i]));
  const iP = cron.recursos.findIndex((r) => r[0] === RECURSO_PESO), p = new Float64Array(cron.ativ.length);
  for (const l of cron.q.prev) if (l[1] === iP) for (let j = 3; j < l.length; j++) p[l[0]] += l[j];
  const ativ = {};
  cron.ativ.forEach((a, i) => {
    ativ[a[c.id]] = [diaParaISO(a[c.blIni]), diaParaISO(a[c.blFim]), diaParaISO(a[c.ini]), diaParaISO(a[c.fim]), Math.round(p[i] * 100) / 100,
      a[c.realIni] != null ? 1 : 0, a[c.realFim] != null ? 1 : 0];
  });
  return { fonte: `Painel Gerencial — ${cron.projeto.id}`, dataRef: diaParaISO(cron.projeto.dataDate), campos: CAMPOS_COMUM, ativ,
    cp: cron.diario?.prev || null, ct: cron.diario?.tend || null };
}
