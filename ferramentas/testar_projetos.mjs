// Controle de projetos: leitura da planilha, situação, mudanças e aviso de revisão nos controles. Dados inventados.
import assert from "node:assert/strict";
import { abaProjetos, avisosRevisao, contar, lerProjetos, mudancas, numeroRevisao, projetosComum, resumoProjetos, revisoes } from "../js/projetos.js";
import { conferirDesenhos, desenhosDe, ordemRev, situacaoFabricar, situacaoTipos } from "../../controles/js/projetos.js";

const DOC = (n, extra) => { const l = Array(20).fill(null); l[1] = `WS-F3-CON-ENG-GEN-CIV-DWG-${n}`; l[2] = `PROJETO EXECUTIVO – TESTE ${n}`; l[3] = "EXECUTIVO"; l[4] = "CIVIL"; l[6] = "Z9"; for (const [k, v] of Object.entries(extra)) l[k] = v; return l; };
const planilha = (linhas) => [[null, "DOCUMENTO", null, null, null, "CONSÓRCIO (CSD)", null, null, "WOSNIAK", null, null, null, null, null, "PLANAVE"],
  [null, "NUMERAÇÃO DO PROJETO", "NOME DO DOCUMENTO", "TIPO", "DISCIPLINA", "STATUS EMISSÃO CONSÓRCIO", "ÚLTIMA REVISÃO EMITIDA", "DATA ÚLTIMA REVISÃO EMITIDA", "STATUS EMISSÃO WOSNIAK", "ÚLTIMA REVISÃO EMITIDA", "DATA ÚLTIMA REVISÃO EMITIDA",
    "REVISÃO DE ANÁLISE", "STATUS DE ANÁLISE", "DATA DE ANÁLISE", "STATUS EMISSÃO PLANAVE", "ÚLTIMA REVISÃO EMITIDA", "DATA ÚLTIMA REVISÃO EMITIDA", "STATUS DOCUMENTO", "STATUS DE ANÁLISE", "DATA DE ANÁLISE"], ...linhas];
const ler = (linhas, num, hoje) => lerProjetos({ Sheets: { R: 1 } }, { utils: { sheet_to_json: () => planilha(linhas) } }, "R", `CONTROLE rev${num}.xlsx`, hoje);
const plan = (rev, data, sdoc, ret = null, dRet = null) => ({ 14: "EMITIDO", 15: rev, 16: data, 17: sdoc, 18: ret, 19: dRet });
const A = [DOC("00001", plan("A1", new Date(2026, 10, 5), "REVISÃO FINAL", "SEM OBJEÇÕES", "10/11/2026")), DOC("00002", plan("0", "05/11/2026", "VERIFICAÇÃO PLANAVE")),
  DOC("00003", { 14: "PENDENTE", 17: "NÃO SE APLICA" }), DOC("00004", { ...plan("A", null, "CANCELADO") }), DOC("00005", plan("0", null, "REVISÃO", "REJEITADO", "19/11/2026")), DOC("00001", plan("C", null, "EMITIDO"))];

assert.equal(abaProjetos(["RESUMO", "STATUS PLANAVE"]), "RESUMO"); assert.equal(abaProjetos(["RESUMO", "CAPEX"]), null);
const P = ler(A, 9, "2026-11-20");
assert.deepEqual(P.docs[0], ["GEN-CIV-DWG-00001", "TESTE 00001", "Executivo", "CIVIL", "semobj", "A1", "2026-11-05", "SEM OBJEÇÕES", "2026-11-10", ""]);   // revisão da Planave, não a do consórcio (Z9)
assert.equal(P.docs[1][6], "2026-11-05");                                  // data como texto
assert.deepEqual(contar(P), { total: 4, emitidos: 3, cancelados: 1, por: { liberado: 0, semobj: 1, analise: 1, revisao: 1, aguardando: 1 } });
assert.match(P.avisos.join(), /repete um código/);
assert.throws(() => ler([], 9), /nenhum documento/); assert.throws(() => ler(A, ""), /número da revisão/);

// parecer da Wosniak: só o da revisão atual rejeita
const W = ler([DOC("00001", { ...plan("02", null, "VERIFICAÇÃO PLANAVE"), 11: 1, 12: "NAP" }), DOC("00002", { ...plan("A", null, "VERIFICAÇÃO PLANAVE"), 11: "A", 12: "NAP" }), DOC("00003", { ...plan("A", null, "VERIFICAÇÃO PLANAVE"), 11: "NÃO ANALISADO", 12: "NÃO ANALISADO" })], 9);
assert.deepEqual(Object.values(projetosComum(W).docs).map((d) => [d[5], situacaoFabricar(d)]), [["NAP na rev. 1", "EM ANÁLISE"], ["NAP", "REJEITADO"], ["", "EM ANÁLISE"]]);

// o que mudou de uma revisão para a outra
const B = ler([DOC("00001", plan("B", new Date(2026, 11, 22), "EMITIDO")), A[1], A[3], A[4], DOC("00006", {})], 10);
assert.deepEqual(mudancas(P, B), [["GEN-CIV-DWG-00001", ["A1", "semobj"], ["B", "liberado"]], ["GEN-CIV-DWG-00006", null, ["", "aguardando"]], ["GEN-CIV-DWG-00003", ["", "aguardando"], null]]);
assert.deepEqual(mudancas(B, B), []);

// qual é a mais nova: o número do nome, nunca a data do arquivo
for (const [n, r] of [["CONTROLE DE PROJETOS EXE rev14.xlsx", 14], ["x rev09 (1).xlsx", 9], ["x_REV.03.xlsx", 3], ["CONTROLE DE PROJETOS EXE_14.10.26.xlsx", null], ["prev14.xlsx", null], ["EXErev07.xlsx", 7], ["rev100.xlsx", 100]]) assert.equal(numeroRevisao(n), r, n);
assert.equal(P.ate, "2026-11-19"); assert.equal(B.ate, "2026-12-22"); assert.equal(ler(A.slice(0, 1).concat([DOC("00007", plan("0", "05/11/2027", "REVISÃO"))]), 9, "2026-12-01").ate, "2026-11-10");   // data futura não conta
const R = revisoes({ projetos: { rev9: resumoProjetos(P), rev10: resumoProjetos(B) } }); assert.deepEqual(R.map((r) => r.num), [10, 9]); assert.deepEqual(revisoes(null), []);
const av1 = (num, ate) => avisosRevisao({ num, ate }, R);
assert.deepEqual(av1(11, "2026-12-28"), { textos: [], foraDeOrdem: false });
assert.match(av1(8, "2026-11-01").textos.join(), /só no histórico/); assert.equal(av1(8, "2026-11-01").foraDeOrdem, false);
assert.match(av1(10, "2026-12-22").textos.join(), /substituída/);
assert.equal(av1(11, "2026-12-01").foraDeOrdem, true); assert.equal(av1(8, "2026-12-28").foraDeOrdem, true); assert.equal(av1(11, "2026-12-22").foraDeOrdem, false);
assert.match(B.avisos.join(), /1 documento aparece como liberado sem o retorno/);

// revisões e desenhos citados nos controles
const revs = ["B", "0", "A2", "A", "02", "A1", "01"]; assert.deepEqual(revs.sort((a, b) => ordemRev(a) - ordemRev(b)), ["0", "01", "02", "A", "A1", "A2", "B"]); assert.equal(ordemRev("R00"), 0);
assert.deepEqual(desenhosDe("WS-F3-CON-ENG-GEN-CIV-DWG-00048-A1 / MCA-00003-01"), [{ cod: "GEN-CIV-DWG-00048", rev: "A1" }, { cod: "GEN-CIV-MCA-00003", rev: "01" }]);
assert.deepEqual(desenhosDe("WS-F3-CON-ENG-GEN-CIV-DWG-00198-R00-B"), [{ cod: "GEN-CIV-DWG-00198", rev: "R00" }]); assert.deepEqual(desenhosDe(null), []);
const u = (onde, n, rev) => ({ onde, cod: "GEN-CIV-DWG-" + n, rev });
const av = conferirDesenhos([u("S1", "00002", "0"), u("S1", "00002", "01"), u("S2", "00005", "R00"), u("S3", "00001", "A1"), u("S4", "00001", "A1"), u("S4", "00001", "A1"), u("S5", "00099", "0")], projetosComum(B).docs);
assert.deepEqual(av.map((a) => [a.tipo, a.onde.join("+"), a.atual]), [["nova", "S3+S4", "B"], ["rejeitado", "S2", "0"], ["difere", "S1", "0"], ["ausente", "S5", undefined]]);

// situação para fabricar: a pior entre os desenhos do tipo; NAP da Wosniak rejeita; liberado sem retorno não libera
const D = { "GEN-CIV-DWG-00001": ["B", "liberado", "", "2026-12-22", "LIBERADO PARA CONSTRUÇÃO", "APR"], "GEN-CIV-DWG-00002": ["A", "semobj", "", "", "SEM OBJEÇÕES", ""], "GEN-CIV-DWG-00003": ["0", "analise", "", "", "", "NAP"], "GEN-CIV-DWG-00004": ["A", "liberado", "", "", "", ""] };
assert.deepEqual(Object.values(D).map(situacaoFabricar), ["LIBERADO", "SEM OBJEÇÕES", "REJEITADO", "EM ANÁLISE"]); assert.equal(situacaoFabricar(undefined), "PENDENTE");
const dw = (...ns) => ns.map((n) => ({ papel: "Forma", dwg: "DWG-0000" + n })), ST = situacaoTipos({ a: dw(1), b: dw(1, 2), c: dw(1, 3), d: [...dw(1), { papel: "Forma", dwg: "não identificada" }], e: [{ papel: "Forma", dwg: "DWG-00001 a 002", ns: ["00001", "00002"] }], f: dw(9) }, D);
assert.deepEqual(Object.values(ST).map((x) => x.sit), ["LIBERADO", "SEM OBJEÇÕES", "REJEITADO", "PENDENTE", "SEM OBJEÇÕES", "PENDENTE"]);
assert.deepEqual(ST.a.docs[0], { papel: "Forma", dwg: "DWG-00001", situacao: "LIBERADO", rev: "B", pln: "LIBERADO PARA CONSTRUÇÃO", data: "22/12/2026", wos: "APR" });
console.log("ok");
