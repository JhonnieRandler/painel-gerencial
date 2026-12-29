/* Modelos de curva da apresentação (aba Apresentação): quais grupos da EAP entram, se só as atividades críticas do P6,
   e as contas de cada modelo — semanas, curva mensal, acumulado e principais desvios. Tudo sai do cronograma VIGENTE.
   Um grupo é guardado pelos NOMES do caminho na EAP, e não pela posição: se a EAP for renumerada, ele é achado de novo;
   se mudar de nome ou sumir, o modelo avisa em vez de somar o grupo errado. */
import { somar, serieMensal } from "./curvas.js";
import { domingo, isoParaDia, limitesSemana } from "./p6.js";

const norma = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const chave = (nomes) => nomes.map(norma).join(" > ");

/** Nomes do caminho de um grupo, do nível 1 até ele. */
export function nomesDe(F, path) {
  const out = [];
  for (let n = F.nos.get(path); n?.path; n = F.nos.get(n.pai)) out.unshift(n.nome);
  return out;
}

const OBRA = "Construção e Montagem", LAJE = "Fundação - Laje Estaqueada - Enrocamentos";
/** Os recortes da reunião de progresso. grupos: caminhos por nome ([] = contrato inteiro). */
export const PRONTOS = [
  { id: "geral", nome: "Curva Geral", grupos: [], criticas: false },
  { id: "engenharia", nome: "Engenharia", grupos: [["Engenharia"]], criticas: false },
  { id: "suprimentos", nome: "Suprimentos", grupos: [["Suprimentos"]], criticas: false },
  { id: "construcao", nome: "Construção", grupos: [[OBRA]], criticas: false },
  { id: "dragagem", nome: "Dragagem", grupos: [[OBRA, "Dragagem, Aterro e Terraplanagem", "Dragagem", "Dragagem (Cota)"]], criticas: false },
  { id: "estaqueamento", nome: "Estaqueamento", grupos: [[OBRA, LAJE, "Estaca Raiz"], [OBRA, LAJE, "Eixo - CH - 0 a 2 - Estacas Ø 1016 mm"],
    [OBRA, LAJE, "Cravação estacas Ø 1219 mm"]], criticas: false },
  { id: "critico", nome: "Caminho Crítico", grupos: [], criticas: true },
];

/** Acha os grupos do modelo na EAP vigente: {paths, faltam (nomes dos que não existem mais)}. */
export function resolver(F, modelo) {
  F._porNome ??= [...F.nos.keys()].filter(Boolean).reduce((m, p) => { const k = chave(nomesDe(F, p)); return m.set(k, [...(m.get(k) || []), p]); }, new Map());
  const paths = [], faltam = [];
  for (const g of modelo.grupos) { const ps = F._porNome.get(chave(g)); ps ? paths.push(...ps) : faltam.push(g.at(-1)); }
  return { paths, faltam };
}

/** O cronograma vigente visto na data de corte de uma semana já publicada (o realizado dele vai até ali). */
export function naSemana(F, corte) {
  const dia = isoParaDia(corte);
  return dia === F.corte ? F : { ...F, corte: dia, ref: Math.round((domingo(dia) - F.s0) / 7) - 1 };
}
/** Grupos (contrato e nível 1) cujo acumulado recalculado difere do retrato publicado na época: o cronograma foi revisado depois. */
export function mudaram(F, r) {
  return r.grupos.filter((g) => g.nivel <= 1).filter((g) => {
    const n = calcular(F, { nome: g.nome, grupos: g.path ? [[g.nome]] : [], criticas: false });
    return n.erro || Math.abs(n.acPrev - g.acPrev) > 5e-5 || Math.abs(n.acReal - g.acReal) > 5e-5;
  }).map((g) => g.nome);
}

const N_DESVIOS = 7;
/** Números de um modelo, em % do próprio recorte. erro = por que ele não pode ser gerado (nada é calculado). */
export function calcular(F, modelo) {
  const { paths, faltam } = resolver(F, modelo);
  if (faltam.length) return { erro: `não existe mais na EAP com este nome: ${faltam.join(", ")}` };
  const S = somar(F, paths, modelo.criticas), P = S.P;
  if (!(P > 0)) return { erro: "nenhuma atividade com peso neste recorte" };
  const ate = (a) => { let s = 0; for (let i = 0; i <= F.ref; i++) s += a[i] || 0; return s / P; };
  const semanas = [];
  for (let i = Math.max(0, F.ref - 3); i <= F.ref; i++) {
    const lb = (S.sem.prev[i] || 0) / P, real = (S.sem.real[i] || 0) / P;
    semanas.push({ fim: limitesSemana(F.s0 + 7 * i)[1], lb, real, desv: real - lb });
  }
  const d = new Map();
  for (const [t, sinal] of [["prev", -1], ["real", 1]]) for (const l of F.sem[t]) if (S.inclui[l[0]])
    for (let j = 3; j < l.length && l[2] + j - 3 <= F.ref; j++) d.set(l[0], (d.get(l[0]) || 0) + sinal * l[j]);
  const desvios = [...d].map(([ia, v]) => ({ id: F.ativ[ia][F.C.id], nome: F.ativ[ia][F.C.nome], desvio: v / P }))
    .filter((x) => x.desvio <= -5e-5).sort((a, b) => a.desvio - b.desvio).slice(0, N_DESVIOS);
  return { nome: modelo.nome, criticas: modelo.criticas, peso: S.peso, semanas, mensal: serieMensal(F, S), acPrev: ate(S.sem.prev), acReal: ate(S.sem.real), desvios };
}
