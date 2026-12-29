// Confere o PDF mínimo do A3 no celular (js/resumoCelular.js): o índice tem de apontar para cada objeto. Uso: node ferramentas/testar_pdf.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
// só a função pura: o resto do arquivo depende da página
const fonte = fs.readFileSync(new URL("../js/resumoCelular.js", import.meta.url), "utf8");
const { pdfDeImagens } = await import("data:text/javascript," + encodeURIComponent(fonte.slice(fonte.indexOf("/** PDF mínimo"))));

const img = Uint8Array.from([0xff, 0xd8, 0, 10, 13, 200, 0xff, 0xd9]);
const t = Buffer.from(pdfDeImagens([{ w: 10, h: 7, img }, { w: 10, h: 7, img }])).toString("latin1");
const ini = +/startxref\n(\d+)/.exec(t)[1];
assert.ok(t.startsWith("%PDF-1.4") && t.slice(ini).startsWith("xref\n0 9\n"));
const linhas = t.slice(ini).split("\n").slice(3, 11);
linhas.forEach((l, i) => { assert.equal(l.length, 19); assert.ok(t.slice(+l.slice(0, 10)).startsWith(`${i + 1} 0 obj`), `objeto ${i + 1}`); });
assert.equal((t.match(/\/MediaBox\[0 0 1190\.55 841\.89\]/g) || []).length, 2);
assert.ok(t.includes(Buffer.from(img).toString("latin1")));
console.log("ok");
