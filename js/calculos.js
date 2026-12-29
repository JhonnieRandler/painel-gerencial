/* Cálculos do painel gerencial a partir do cronograma (js/p6.js).
   calcularRetrato(cron) -> "retrato" da semana: o resumo pequeno (~100 KB) que fica salvo PARA SEMPRE no
   Firebase, um por data de corte. O cronograma completo é substituído a cada semana; o retrato não.

   Convenções
   - Semanas como a coluna "Semana Obra" do Power BI (p6.js: semanaDe): domingo a sábado até 21/11/2026, depois
     segunda a domingo. A data de corte (um domingo) conta inteira: a semana de referência é a que termina nela.
   - Avanço físico ponderado pelo recurso RECURSO_PESO (Ponderador OTWS), como no Power BI.
   - Tendência acumulada = realizado até o corte + tendência (saldo replanejado) depois dele.
   Módulo puro (navegador e Node). */
import { RECURSO_PESO, diaParaISO, domingo } from "./p6.js";

const r0 = (v) => Math.round(v);

/** Confere a semana antes de publicar: arquivo trocado, incompleto ou de outra semana. `ant` = retrato da semana
    anterior já publicada (ou null). {erros: impedem publicar, alertas: pedem confirmação}. */
export function conferirSemana(cron, r, ant = null) {
  const erros = [], alertas = [], k = r.kpis, T = r.pesoTotal, pct = (v) => (v * 100).toFixed(2).replace(".", ",") + "%";
  if (!(T > 0) || ![k.lbAcum, k.realAcum].every(Number.isFinite)) return { erros: [`O previsto não tem o recurso de peso ${RECURSO_PESO}: confira o fQuantidades Previsto.`], alertas };
  if (cron.projeto.dataDate !== domingo(cron.projeto.dataDate)) erros.push("A data de corte não é um domingo: a semana ficaria de fora do avanço. Confira a Data Date do P6 (dia/mês/ano).");
  const g = r.grupos.find((x) => x.path === ""), tend = g.tend.reduce((s, v) => s + v, 0) / T;
  if (Math.abs(tend - 1) > 0.001) alertas.push(`A tendência termina em ${pct(tend)}, e não em 100%: o Realizado ou a Tendência pode ser de outra semana.`);
  if (!(k.realSem > 0)) alertas.push("O realizado da semana é zero: o fQuantidades Real pode ser o da semana anterior.");
  if (k.lbAcum > 0 && k.lbAcum === k.realAcum) alertas.push("O previsto é idêntico ao realizado: o arquivo do Previsto pode estar trocado.");
  if (ant) {
    if (k.realAcum < ant.kpis.realAcum - 1e-6) alertas.push(`O realizado acumulado caiu de ${pct(ant.kpis.realAcum)} para ${pct(k.realAcum)}.`);
    if (Math.abs(T / ant.pesoTotal - 1) > 1e-4) alertas.push(`O peso total do contrato mudou ${pct(T / ant.pesoTotal - 1)} em relação à semana anterior: pode faltar atividade no arquivo.`);
    // a linha de base não muda toda semana: a já publicada diz quanto deveria estar previsto até este corte
    const gA = ant.grupos.find((x) => x.path === ""), desl = Math.round((Date.parse(r.s0) - Date.parse(ant.s0)) / 6048e5);
    const lbA = acumAte(gA.prev, r.semana - 1 + desl) / ant.pesoTotal;
    if (Math.abs(lbA - k.lbAcum) > 1e-3) alertas.push(`A linha de base até o corte é ${pct(k.lbAcum)}; pela última publicação seria ${pct(lbA)}. Confira o arquivo do Previsto (ou se a linha de base mudou).`);
  }
  return { erros, alertas };
}

/** Soma acumulada de um array. */
export const acumular = (a) => { let s = 0; return a.map((v) => (s += v || 0)); };
/** Valor acumulado até o índice i (inclusive); i < 0 = 0. */
export const acumAte = (a, i) => { let s = 0; for (let j = 0; j <= Math.min(i, a.length - 1); j++) s += a[j] || 0; return s; };

/** Caminhos de EAP ancestrais (nível 1..n) de "6,1,1,1" -> ["6", "6,1", "6,1,1", "6,1,1,1"]. */
const ancestrais = (p) => { const s = String(p || "").split(",").filter(Boolean); return s.map((_, i) => s.slice(0, i + 1).join(",")); };

/**
 * Séries semanais do recurso de peso por grupo de EAP (até `nivelMax`) e por atividade.
 * Devolve { nSem, k, grupos: Map(path -> {prev, real, tend}), porAtiv: Map(ia -> {prev, real, tend}) }.
 */
export function series(cron, nivelMax = 3) {
  const iP = cron.recursos.findIndex((r) => r[0] === RECURSO_PESO);
  if (iP < 0) throw new Error(`O cronograma não tem o recurso de peso ${RECURSO_PESO}`);
  const k = Math.round((domingo(cron.projeto.dataDate) - cron.s0) / 7);     // 1ª semana aberta (índice)
  let nSem = k + 1;
  for (const t of ["prev", "real", "tend"]) for (const l of cron.q[t]) if (l[1] === iP) nSem = Math.max(nSem, l[2] + l.length - 3);
  const novo = () => ({ prev: new Float64Array(nSem), real: new Float64Array(nSem), tend: new Float64Array(nSem) });
  const grupos = new Map([["", novo()]]), porAtiv = new Map();
  const chaves = cron.ativ.map((a) => ["", ...ancestrais(a[4]).slice(0, nivelMax)]);
  for (const t of ["prev", "real", "tend"]) {
    for (const l of cron.q[t]) {
      if (l[1] !== iP) continue;
      const ia = l[0], k0 = l[2];
      let pa = porAtiv.get(ia); if (!pa) porAtiv.set(ia, (pa = novo()));
      const gs = chaves[ia].map((c) => { let g = grupos.get(c); if (!g) grupos.set(c, (g = novo())); return g; });
      for (let j = 3; j < l.length; j++) {
        const s = k0 + j - 3, v = l[j];
        // tendência: antes do corte vale o realizado (somado abaixo); depois, a tendência do P6
        if (t === "tend" && s < k) continue;
        pa[t][s] += v; for (const g of gs) g[t][s] += v;
        if (t === "real" && s < k) { pa.tend[s] += v; for (const g of gs) g.tend[s] += v; }
      }
    }
  }
  return { nSem, k, grupos, porAtiv, iP };
}

/** Peso (total previsto) de uma série. */
const total = (s) => s.prev.reduce((a, v) => a + v, 0);

export function calcularRetrato(cron, { nivelMax = 3 } = {}) {
  const S = series(cron, nivelMax);
  const { nSem, k } = S;
  const T = total(S.grupos.get(""));
  const ref = k - 1;                                    // última semana fechada (índice)
  const tot = S.grupos.get("");
  const acP = acumAte(tot.prev, ref), acR = acumAte(tot.real, ref);

  // grupos da EAP: séries em valores absolutos (inteiros) — o painel calcula os percentuais
  const nomeEap = (p) => (p === "" ? "Contrato" : cron.eap[p] || p);
  const grupos = [...S.grupos.entries()]
    .map(([path, s]) => {
      const peso = total(s);
      return {
        path, nome: nomeEap(path), nivel: path ? path.split(",").length : 0, peso: peso / T,
        acPrev: peso ? acumAte(s.prev, ref) / peso : 0, acReal: peso ? acumAte(s.real, ref) / peso : 0,
        prev: Array.from(s.prev, r0), real: Array.from(s.real.slice(0, k), r0), tend: Array.from(s.tend, r0),
      };
    })
    .filter((g) => g.path === "" || g.peso > 0)
    .sort((a, b) => a.path.localeCompare(b.path, "pt", { numeric: true }));

  // atividades
  const A = cron.ativ, C = Object.fromEntries(cron.campos.map((c, i) => [c, i]));
  const at = (ia) => A[ia];
  const nomeGrupo = (p, n) => nomeEap(ancestrais(p)[n - 1] ?? "");

  // impacto no desvio: previsto - realizado acumulado de cada atividade, em % do contrato
  const impacto = [];
  for (const [ia, s] of S.porAtiv) {
    const p = acumAte(s.prev, ref), r = acumAte(s.real, ref);
    const d = (r - p) / T;
    if (Math.abs(d) < 1e-6) continue;
    const a = at(ia), peso = total(s);
    impacto.push({ id: a[C.id], nome: a[C.nome], grupo: nomeGrupo(a[C.eap], 2), status: a[C.status], critica: a[C.critica],
      desvio: d, peso: peso / T, acPrev: peso ? p / peso : 0, acReal: peso ? r / peso : 0, fim: a[C.fim], blFim: a[C.blFim] });
  }
  impacto.sort((a, b) => a.desvio - b.desvio);

  // marcos: atividades da EAP "1" (MARCOS) — nível 1 cujo nome contém MARCO
  const raizMarcos = Object.entries(cron.eap).filter(([p, n]) => p && !p.includes(",") && /marco/i.test(n)).map(([p]) => p);
  const marcos = A.filter((a) => raizMarcos.some((r) => a[C.eap] === r || String(a[C.eap]).startsWith(r + ",")))
    .map((a) => ({ id: a[C.id], nome: a[C.nome], grupo: nomeEap(a[C.eap]), status: a[C.status], critica: a[C.critica],
      blFim: a[C.blFim] ?? a[C.blIni], fim: a[C.realFim] ?? a[C.fim] ?? a[C.ini], realFim: a[C.realFim], varFim: a[C.varFim] }))
    .sort((a, b) => (a.blFim ?? 9e9) - (b.blFim ?? 9e9));

  // término do projeto e contagens
  const maxDe = (i) => A.reduce((m, a) => Math.max(m, a[i] ?? -Infinity), -Infinity);
  const contagem = { total: A.length, concluidas: 0, andamento: 0, naoIniciadas: 0, criticas: 0, atrasadasInicio: 0, atrasadasFim: 0 };
  const dd = cron.projeto.dataDate;
  for (const a of A) {
    contagem[["naoIniciadas", "andamento", "concluidas"][a[C.status]]]++;
    if (a[C.critica] && a[C.status] !== 2) contagem.criticas++;
    if (a[C.status] === 0 && a[C.blIni] != null && a[C.blIni] < dd) contagem.atrasadasInicio++;
    if (a[C.status] !== 2 && a[C.blFim] != null && a[C.blFim] <= dd) contagem.atrasadasFim++;
  }

  const semP = tot.prev[ref] || 0, semR = tot.real[ref] || 0;
  return {
    versao: 3,
    corte: diaParaISO(dd),
    s0: diaParaISO(cron.s0),
    semana: ref + 1,                                 // número da semana de referência (última fechada)
    nSem,
    projeto: { id: cron.projeto.id, nome: cron.projeto.nome, baseline: cron.projeto.baseline },
    pesoTotal: Math.round(T * 100) / 100,
    kpis: {
      lbAcum: acP / T, realAcum: acR / T, desvAcum: (acR - acP) / T, spi: acP ? acR / acP : null,
      lbSem: semP / T, realSem: semR / T, desvSem: (semR - semP) / T,
      terminoBL: maxDe(C.blFim), terminoTend: maxDe(C.fim), contagem,
    },
    grupos,
    impacto: [...impacto.slice(0, 25), ...impacto.slice(-10).filter((x) => x.desvio > 0 && !impacto.slice(0, 25).includes(x))],
    marcos,
    janela: calcularJanela(cron),
    // R$ por mês do recurso de peso (curva financeira): meses em ordem, previsto (LB), realizado e tendência
    mensal: (() => {
      const M = cron.mensal || {}, ks = [...new Set(["prev", "real", "tend"].flatMap((t) => Object.keys(M[t] || {})))].sort();
      return { meses: ks, prev: ks.map((k) => M.prev?.[k] || 0), real: ks.map((k) => M.real?.[k] || 0), tend: ks.map((k) => M.tend?.[k] || 0) };
    })(),
  };
}

/** Visão de 4 meses: atividades que tocam o intervalo [semana de referência, corte + 4 meses].
    Cada uma: [id, nome, eap, blIni, blFim, ini, fim, status, critica, folga] (datas em dias). */
export const JANELA_CAMPOS = ["id", "nome", "eap", "blIni", "blFim", "ini", "fim", "status", "critica", "folga"];
export function calcularJanela(cron, { semanasAntes = 1, dias = 122 } = {}) {
  const C = Object.fromEntries(cron.campos.map((c, i) => [c, i]));
  const dd = cron.projeto.dataDate, ini = domingo(dd) - 7 * semanasAntes, fim = dd + dias;
  const ativ = [];
  for (const a of cron.ativ) {
    const i = a[C.ini] ?? a[C.blIni], f = a[C.fim] ?? a[C.blFim] ?? i;
    if (i == null || f < ini || i > fim) continue;
    ativ.push([a[C.id], a[C.nome], a[C.eap], a[C.blIni], a[C.blFim], a[C.ini], a[C.fim], a[C.status], a[C.critica] ? 1 : 0, a[C.folga]]);
  }
  ativ.sort((x, y) => String(x[2]).localeCompare(String(y[2]), "pt", { numeric: true }) || (x[5] ?? 0) - (y[5] ?? 0));
  // nomes da EAP níveis 1 e 2 das atividades da janela (inclusive grupos sem peso, que não estão em "grupos")
  const nomes = {};
  for (const a of ativ) for (const p of ancestrais(a[2]).slice(0, 2)) if (!(p in nomes)) nomes[p] = cron.eap[p] || p;
  return { ini: diaParaISO(ini), fim: diaParaISO(fim), campos: JANELA_CAMPOS, nomes, ativ };
}

/** A EAP vigente (F) mudou de posição ou de nome em relação à do retrato? null = é a mesma. Se mudou, devolve a função
    caminho vigente -> caminho no retrato, achado pelos nomes (null = o grupo não existia naquela semana). */
export function mapaEap(r, F) {
  const nomeR = new Map(r.grupos.map((g) => [g.path, g.nome]));
  if (r.grupos.every((g) => !g.path || F.nos.get(g.path)?.nome === g.nome)
    && [...F.nos.values()].every((n) => !n.path || n.nivel > 3 || n.path.endsWith("*") || !(n.peso > 0) || nomeR.has(n.path))) return null;
  const nomes = (p, nome) => p.split(",").map((_, i, a) => nome(a.slice(0, i + 1).join(","))).join(" > ");
  const porNome = new Map(r.grupos.map((g) => [nomes(g.path, (p) => nomeR.get(p)), g.path]));
  return (p) => porNome.get(nomes(p, (q) => F.nos.get(q)?.nome)) ?? null;
}

/** Impacto de cada parte no desvio do contrato (desvio x peso), em centésimos de %, somando exatamente o alvo (o desvio do pai já
    arredondado): a sobra do arredondamento vai para as maiores frações. Se as partes não cobrem o pai, só arredonda. */
export function impactos(alvo, ms) {
  const v = ms.map((m) => (m.acReal - m.acPrev) * m.peso * 1e4), base = v.map(Math.floor), sobra = alvo - base.reduce((a, b) => a + b, 0);
  if (sobra < 0 || sobra > v.length) return v.map((x) => Math.round(x) || 0);
  const maiores = v.map((x, i) => i).sort((a, b) => (v[b] - base[b]) - (v[a] - base[a])).slice(0, sobra);
  return base.map((b, i) => b + (maiores.includes(i) ? 1 : 0));
}
