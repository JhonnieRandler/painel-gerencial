// Leitores das planilhas e conferência da semana: arquivo trocado ou com coluna mexida tem de ser recusado ou avisado.
// Uso: node ferramentas/testar_leitores.mjs ["C:\Projetos\Avanco\gerencial"]   (com a pasta, usa também os arquivos reais)
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { juntarMeses, lerApropriacao } from "../js/efetivo.js";
import { lerMedicao } from "../js/medicao.js";
import { apurarPPC, copiarGrupos, encerrada, lerProgramacao, linhasEntregas, progEncerrada, progDoCorte, unidades } from "../js/programacao.js";
import { curvasDiarias, diaParaISO, identificar, montarCronograma, semanaObra } from "../js/p6.js";
import { calcularRetrato, conferirSemana, impactos, mapaEap } from "../js/calculos.js";
import { dcma, textoXer } from "../js/analise.js";
const XLSX = createRequire(import.meta.url)("../../controles/js/xlsx-0.20.3.full.min.js");
const livro = (abas) => { const wb = XLSX.utils.book_new(); for (const [n, l] of Object.entries(abas)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(l), n); return wb; };

// apropriação: a ordem das colunas pode mudar; sem o título, recusa
const dia = (cab, pessoa) => [["APROPRIAÇÃO"], cab, ...pessoa, ["RESUMO DIÁRIO"], ["EFETIVO INDIRETO", 8, 1], ["EFETIVO DIRETO", 8, 0]];
const cab = ["MOBILIZADO", "OPERACIONAL", "MATRÍCULA", "NOME", "FUNÇÃO"], funcoes = (l) => Object.keys(lerApropriacao(livro({ 20261210: l }), XLSX).nomesFuncao);
assert.deepEqual(funcoes(dia(cab, [[null, null, null, null, "ENGENHARIA"], [1, null, 7, "FULANO", "ENGENHEIRO"]])), ["ENGENHEIRO"]);
assert.deepEqual(funcoes(dia(["MOBILIZADO", "OPERACIONAL", "MATRÍCULA", "CPF", "NOME", "FUNÇÃO"], [["1", null, 7, 123, "FULANO", "ENGENHEIRO"]])), ["ENGENHEIRO"]);
assert.throws(() => funcoes(dia(["MOBILIZADO", "OPERACIONAL", "MATRÍCULA", "NOME", "CARGO"], [[1, null, 7, "FULANO", "ENGENHEIRO"]])), /falta a coluna FUNCAO/);
assert.throws(() => funcoes(dia(cab, [["sim", null, 7, "FULANO", "ENGENHEIRO"]])), /nenhuma pessoa/);

// medição e programação: coluna com outro nome não vira zero
assert.throws(() => lerMedicao(livro({ RESUMO: [["Nº MED.", "COMPETÊNCIA", "ADIANTAMENTO", "MEDIÇÃO DE SERVIÇOS"]], CAPEX: [[]] }), XLSX), /medicao servicos/);
const prog = ["ID 6WLA", "ID P6", "Disciplina", "Atividade", "Responsável", "Início", "Término", "Status Make-Ready", "Avanço real (%)", "Concluída? (S/N)", "Causa"];
assert.ok(lerProgramacao(livro({ W0: [prog] }), XLSX));
assert.throws(() => lerProgramacao(livro({ W0: [prog.map((c) => (/^Concl/.test(c) ? "Feita?" : c))] }), XLSX), /"concluida"/);

// PPC: atividades agrupadas valem uma; um N no grupo derruba o grupo; a semana seguinte repete o grupo
const it = (nome, concl, causa, grupo) => ({ id6: nome, disc: "D", nome, dias: { "2026-12-07": 1 }, concl, causa, ...(grupo && { grupo }) });
const semana = (itens) => ({ inicio: "2026-12-06", fim: "2026-12-12", itens });
const s1 = semana([it("a", "S"), it("c1", "S", null, "Drag"), it("c2", "N", "maré", "Drag"), it("c3", null, null, "Drag"), it("b", "N")]), p1 = apurarPPC(s1);
assert.deepEqual([p1.programadas, p1.concluidas, p1.nao, p1.pendentes, p1.causas], [3, 1, 2, 0, { "maré": 1, "(sem causa informada)": 1 }]);
s1.itens[2].concl = "S"; assert.equal(apurarPPC(s1).pendentes, 1);                   // falta resposta de uma do grupo
s1.itens[3].concl = "S"; assert.equal(unidades(s1)[1].concl, "S"); assert.equal(apurarPPC(s1).ppc, 2 / 3);
const s2 = { semana: semana([it("c1", "S"), it("c2", "S"), it("a", "S")]) }, s3 = { semana: semana([it("c1", "S"), it("a", "S")]) };
assert.ok(copiarGrupos({ semana: s1 }, s2)); assert.equal(s2.ppc.programadas, 2); assert.ok(!copiarGrupos({ semana: s1 }, s2));
assert.ok(!copiarGrupos({ semana: s1 }, s3) && !s3.semana.itens[0].grupo);            // sobrou só uma: continua avulsa

// XER nos dois formatos
assert.equal(textoXer(Buffer.from("CONSTRUÇÃO", "utf8")), "CONSTRUÇÃO");
assert.equal(textoXer(Buffer.from("CONSTRUÇÃO", "latin1")), "CONSTRUÇÃO");

const G = process.argv[2];
if (G && existsSync(G)) {
  const abre = (r, op) => XLSX.read(readFileSync(join(G, readdirSync(G).find((n) => r.test(n)))), { cellDates: true, ...op });
  assert.ok(lerMedicao(abre(/^Medi/, { sheets: ["RESUMO", "CAPEX"] }), XLSX).acum.servicos > 0);
  assert.ok(lerProgramacao(abre(/PROGRAMACAO/), XLSX).ppc.programadas > 0);
  assert.ok(Object.keys(lerApropriacao(abre(/^APROP/), XLSX).meses).length > 1);
  const arqs = {}, B = join(G, "BI");
  for (const f of readdirSync(B)) if (/\.csv$/i.test(f)) { const t = readFileSync(join(B, f), "utf8"), k = identificar(f, t); if (k) arqs[k] ??= t; }
  const conf = (a, ant) => { const c = montarCronograma(a), r = calcularRetrato(c); return { c, r, ...conferirSemana(c, r, ant) }; };
  const ok = conf(arqs); assert.deepEqual([ok.erros, ok.alertas], [[], []], "os arquivos certos passam sem aviso");
  assert.deepEqual(conferirSemana(ok.c, ok.r, ok.r).alertas, []);
  assert.ok(conf({ ...arqs, prev: arqs.tend }, ok.r).alertas.some((x) => /linha de base/.test(x)), "Tendência no lugar do Previsto");
  assert.ok(conferirSemana(ok.c, { ...ok.r, kpis: { ...ok.r.kpis, realSem: 0, realAcum: 0 } }, ok.r).alertas.length >= 2, "Real de outra semana");
  assert.match(conferirSemana({ projeto: { dataDate: ok.c.projeto.dataDate - 1 } }, ok.r).erros[0], /domingo/);
  assert.match(conferirSemana(ok.c, { ...ok.r, pesoTotal: 0 }).erros[0], /peso/);
}

// virada do ano: arquivo que recomeça em janeiro não apaga os meses já publicados
{ const m = (dia, f) => ({ dia, funcoes: { [f]: [0, 1, 0] } });
  const ant = { primeiroDia: "2026-03-02", ultimoDia: "2026-12-31", ultimo: ["2026-12-31"], nomesFuncao: { A: "A" }, meses: { "2026-11": m("2026-11-30", "A"), "2026-12": m("2026-12-31", "A") } };
  const novo = { primeiroDia: "2027-01-04", ultimoDia: "2027-01-08", ultimo: ["2027-01-08"], nomesFuncao: { B: "B" }, meses: { "2027-01": m("2027-01-08", "B") } };
  const { doc, mantidos } = juntarMeses(novo, ant);
  assert.deepEqual([mantidos, Object.keys(doc.meses), doc.primeiroDia, doc.ultimoDia, Object.keys(doc.nomesFuncao)], [["2026-11", "2026-12"], ["2026-11", "2026-12", "2027-01"], "2026-03-02", "2027-01-08", ["A", "B"]]);
  assert.equal(juntarMeses({ ...novo, meses: { "2026-12": m("2026-12-15", "B"), ...novo.meses } }, ant).doc.meses["2026-12"].dia, "2026-12-15");   // mês repetido: vale o arquivo novo
  assert.equal(juntarMeses(novo, null).doc, novo); }
// medição com números inventados: cada valor vai para a sua coluna, e BM vazio fica de fora
{ const cabM = ["Nº MED.", "COMPETÊNCIA", "ADIANTAMENTO", "MEDIÇÃO SERVIÇOS", "ADITIVOS", "REAJUSTE", "FATURAMENTO DIRETO", "VALOR BRUTO", "RETENÇÃO CONTRATUAL", "VALOR DESCONTO", "GLOSA", "RETENÇÃO: ISS", "RETENÇÃO: INSS", "VALOR LÍQUIDO"];
  const bm = (n, serial, s) => [n, serial, 0, s, 0, 0, 0, s, 0, 0, 0, 0, 0, s * 0.9], vazio = [3, 46357, ...Array(12).fill(null)];
  const m = lerMedicao(livro({ RESUMO: [["VALOR TOTAL DO CONTRATO"], [1000], cabM, bm(1, 46296, 100), bm(2, 46327, 50.5), vazio, ["ACUM.", null, 0, 150.5, 0, 0, 0, 150.5, 0, 0, 0, 0, 0, 135.45]],
    CAPEX: [[null, "Activity Name", "Total", 46296, null], [], ["X1", "Pacote", 200, 100, 90]] }), XLSX), I = Object.fromEntries(m.campos.map((c, i) => [c, i]));
  assert.deepEqual(m.quadro.map((l) => [l[I.n], l[I.comp], l[I.servicos], l[I.liquido]]), [[1, "2026-10", 100, 90], [2, "2026-11", 50.5, 45.45]]);
  assert.deepEqual([m.contrato, m.competencia, m.acum.servicos, m.acum.liquido], [1000, "2026-11", 150.5, 135.45]);
  assert.deepEqual([m.capex.meses, m.capex.pacotes], [["2026-10"], [{ codigo: "X1", nome: "Pacote", total: 200, prev: [100], real: [90] }]]); }

// programação do A3: a que abre no corte (domingo) ou na segunda seguinte
assert.equal(progDoCorte(["2026-12-06", "2026-12-14"], "2026-12-13"), "2026-12-14");
assert.equal(progDoCorte(["2026-12-06", "2026-12-13", "2026-12-20"], "2026-12-13"), "2026-12-13");
assert.equal(progDoCorte(["2026-12-20"], "2026-12-13"), undefined);
assert.ok(encerrada({ fim: "2026-12-26" }, "2026-12-29") && !encerrada({ fim: "2027-01-03" }, "2026-12-29"));
// PPC da apresentação: só o da semana que se encerrou no corte, nunca o de outra
assert.equal(progEncerrada(["2026-12-06", "2026-12-13", "2026-12-20", "2026-12-27"], "2026-12-27"), "2026-12-20");
assert.equal(progEncerrada(["2026-12-21", "2026-12-28"], "2026-12-27"), "2026-12-21");
assert.equal(progEncerrada(["2026-12-13", "2026-12-27"], "2026-12-27"), undefined);

// EAP renumerada: o grupo da semana antiga é achado pelo nome, não pela posição
{ const eap = (o) => ({ nos: new Map(Object.entries({ "": "Contrato", ...o }).map(([path, nome]) => [path, { path, nome, nivel: path ? path.split(",").length : 0, peso: 1 }])) });
  const r = { grupos: [...eap({ 6: "OBRA", "6,1": "CAIS", 7: "UTILIDADES" }).nos.values()] };
  assert.equal(mapaEap(r, eap({ 6: "OBRA", "6,1": "CAIS", 7: "UTILIDADES" })), null);
  const m = mapaEap(r, eap({ 6: "NOVA", 7: "OBRA", "7,1": "CAIS", 8: "UTILIDADES" }));
  assert.deepEqual(["", "6", "7", "7,1", "8"].map(m), ["", null, "6", "6,1", "7"]);
  assert.ok(mapaEap(r, eap({ 6: "OBRA", "6,1": "CAIS", 7: "UTILIDADES", 8: "NOVA" }))); }
// curva diária do P6: o acumulado de cada dia fica a menos de 0,01% do valor exato, sem somar arredondamentos
const [, ...curva] = curvasDiarias({ linhas: [{ a: "A1", dia: new Map(Array.from({ length: 70 }, (_, i) => [20000 + i, 1])) }] }).A1;
curva.reduce((s, v, i) => { assert.ok(Math.abs(s + v - (i + 1) / 70 * 1e4) <= 0.5); return s + v; }, 0);
// cronograma todo concluído: mensagem clara em vez de travar
assert.throws(() => dcma({ TASK: [{ status_code: "TK_Complete", task_type: "TT_Task" }] }), /estão concluídas/);
// quadro de entregas da apresentação: mesmo começo na mesma linha, o resto sob o pacote, avulsa sozinha
{ const at = (nome, pacote, concl = "S", o = {}) => ({ nome, pacote, concl, disc: "D", dias: { "2026-12-14": 1 }, ...o });
  const L = linhasEntregas({ inicio: "2026-12-13", fim: "2026-12-19", itens: [at("Guarita", "Canteiro"), at("Refeitório - Pintura do piso", "Canteiro"), at("Refeitório - Pintura do teto", "Canteiro", "N", { causa: "Chuva" }),
    at("Rede Externa De Esgoto", "Canteiro"), at("Rede Externa De Elétrica", "Canteiro", null), at("Silo 01", "Central"), at("Caixa", "Central", "N"), at("Cota -08", null, "N", { grupo: "Dragagem" }), at("Cota -14", null, "S", { grupo: "Dragagem" })] });
  assert.deepEqual(L.map((x) => [x.titulo, ...x.itens.map((i) => `${i.concl ?? "?"} ${i.nome}`)]), [[null, "S Guarita – Canteiro"], ["Refeitório", "S Pintura do piso", "N Pintura do teto"], ["Rede Externa", "S Esgoto", "? Elétrica"],
    ["Central", "S Silo 01", "N Caixa"], [null, "N Dragagem"]]); assert.equal(L[1].itens[1].causa, "Chuva"); }
// semana da obra: fecha no domingo, mesmo com a planilha de domingo a sábado
assert.deepEqual(["2026-12-13", "2026-12-14", "2026-12-27", "2026-11-22", "2026-11-15"].map((i) => semanaObra(i).map(diaParaISO).join(" ")),
  ["2026-12-14 2026-12-20", "2026-12-14 2026-12-20", "2026-12-28 2027-01-03", "2026-11-22 2026-11-29", "2026-11-15 2026-11-21"]);
// impacto no contrato: a soma mostrada é o desvio total mesmo com o arredondamento; partes que não cobrem o total só são arredondadas
const parte = (peso, desvio) => ({ peso, acPrev: 0.5, acReal: 0.5 + desvio });
assert.deepEqual(impactos(-100, [parte(1 / 3, -0.01), parte(1 / 3, -0.01), parte(1 / 3, -0.01)]).reduce((a, b) => a + b, 0), -100);
assert.deepEqual(impactos(-150, [parte(0.5, -0.04), parte(0.5, 0.01), parte(0, 0)]), [-200, 50, 0]);
assert.deepEqual(impactos(-300, [parte(0.5, -0.04)]), [-200]);
console.log("ok");
