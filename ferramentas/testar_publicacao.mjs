// Confere a publicação da semana (firebase/gerencial.js) com um Firestore de mentira.
// Uso: node ferramentas/testar_publicacao.mjs
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
globalThis.B = { docs: new Map(), cairEm: Infinity, n: 0 };
const falso = `
const ref = (a, ...p) => ({ path: [a?.path, ...p].filter((x) => typeof x === "string").join("/") });
export const doc = (a, ...p) => (p.length ? ref(a, ...p) : ref(a, "auto" + Math.random())), collection = ref;
const foto = (path) => ({ id: path.split("/").at(-1), ref: { path }, exists: () => B.docs.has(path), data: () => B.docs.get(path) });
const mescla = (a, b) => { const o = { ...a }; for (const k in b) o[k] = b[k]?.constructor === Object ? mescla(o[k], b[k]) : b[k]; return o; };
const grava = (l) => { if (++B.n > B.cairEm) throw new Error("rede caiu"); for (const [r, v, o] of l) v === null ? B.docs.delete(r.path) : B.docs.set(r.path, o?.merge ? mescla(B.docs.get(r.path), v) : v); };
export const getDoc = async (r) => foto(r.path), setDoc = async (r, v, o) => grava([[r, v, o]]), addDoc = async (c, v) => grava([[doc(c), v]]), deleteDoc = async (r) => grava([[r, null]]);
export const getDocs = async (c) => ({ docs: [...B.docs.keys()].filter((k) => k.startsWith(c.path + "/")).map(foto) });
export const writeBatch = () => { const l = []; return { set: (r, v, o) => l.push([r, v, o]), delete: (r) => l.push([r, null]), commit: async () => grava(l) }; };
export const serverTimestamp = () => 0, updateDoc = async () => {}, deleteField = () => null, getApps = () => [], initializeApp = () => ({}), initializeFirestore = () => ({}), getFirestore = initializeFirestore;
export class FieldPath {}`;
registerHooks({
  resolve: (e, c, prox) => (e.startsWith("https://www.gstatic.com/") ? { url: "data:text/javascript," + encodeURIComponent(falso), shortCircuit: true } : prox(e, c)),
});
const G = await import("../firebase/gerencial.js");
const { CAMPOS_ATIV } = await import("../js/p6.js");
const semana = (corte, marca) => ({
  cron: { projeto: { dataDate: Date.parse(corte) / 864e5, id: "P", nome: "P" }, campos: CAMPOS_ATIV, recursos: [], eap: {}, ativ: [[marca]], q: { prev: [[marca]], real: [], tend: [] }, qm: null, diario: { prev: {}, tend: {} } },
  retrato: { corte, semana: 1, kpis: { lbAcum: 0, realAcum: 0, desvAcum: 0, spi: 1 }, projeto: { id: marca } },
});
const estado = async () => [(await G.lerCronograma()).ativ[0][0], (await G.lerCronograma()).q.prev[0][0], (await G.lerIndice()).ultimo];

await G.publicarSemana(semana("2026-12-13", "a"));
assert.deepEqual(await estado(), ["a", "a", "2026-12-13"]);
// a rede cai em cada ponto da publicação seguinte: o vigente é sempre inteiro, o antigo ou o novo
for (let k = 0; k < 6; k++) {
  const antes = new Map(B.docs); B.n = 0; B.cairEm = k;
  await new Promise((r) => setTimeout(r, 2));
  await G.publicarSemana(semana("2026-12-20", "b")).catch(() => {});
  B.cairEm = Infinity;
  const e = (await estado()).join();
  assert.ok(e === "a,a,2026-12-13" || e === "b,b,2026-12-20", `caiu na gravação ${k + 1}: ${e}`);
  B.docs = antes;
}
await G.publicarSemana(semana("2026-12-20", "b"));
assert.deepEqual(await estado(), ["b", "b", "2026-12-20"]);
assert.equal([...B.docs.keys()].filter((k) => /cronograma\/\d+_/.test(k)).length, 4);      // as partes velhas saíram
// semana antiga: entra o retrato, e o vigente e a última continuam
await G.publicarSemana(semana("2026-12-06", "velha"));
assert.deepEqual(await estado(), ["b", "b", "2026-12-20"]);
assert.equal((await G.lerRetrato("2026-12-06")).projeto.id, "velha");
console.log("ok");
