// Leitores das planilhas e conferência da semana: arquivo trocado ou com coluna mexida tem de ser recusado ou avisado.
// Uso: node ferramentas/testar_leitores.mjs ["C:\Projetos\Avanco\gerencial"]   (com a pasta, usa também os arquivos reais)
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { lerApropriacao } from "../js/efetivo.js";
import { lerMedicao } from "../js/medicao.js";
import { lerProgramacao } from "../js/programacao.js";
import { identificar, montarCronograma } from "../js/p6.js";
import { calcularRetrato, conferirSemana } from "../js/calculos.js";
import { textoXer } from "../js/analise.js";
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
console.log("ok");
