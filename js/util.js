/* Formatação e utilidades comuns das telas (pt-BR; datas como "dias desde 1970" em UTC). */
import { isoParaDia } from "./p6.js";

export const $ = (s) => document.querySelector(s);
export const DIA = 864e5;
export const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const nf = (d) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
export const fP = (v, d = 2) => (v == null || !Number.isFinite(v) ? "—" : nf(d).format(v * 100) + "%");
export const fPP = (v, d = 2) => (v == null || !Number.isFinite(v) ? "—" : (v > 0 ? "+" : "") + nf(d).format(v * 100) + "%");   // desvio em pontos, escrito com "%" (pedido do usuário)
export const fRel = (v) => (v == null || !Number.isFinite(v) ? "—" : (v > 0 ? "+" : "") + nf(2).format(v * 100) + "%");
export const fData = (dia) => (dia == null || !Number.isFinite(dia) ? "—" : new Date(dia * DIA).toLocaleDateString("pt-BR", { timeZone: "UTC" }));
export const fDataC = (dia) => new Date(dia * DIA).toLocaleDateString("pt-BR", { timeZone: "UTC", day: "2-digit", month: "2-digit" });
export const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const fMes = (dia) => { const d = new Date(dia * DIA); return `${MES[d.getUTCMonth()]}/${String(d.getUTCFullYear()).slice(2)}`; };
export const fBR = (iso) => fData(isoParaDia(iso));
/** "2026-11" -> "nov/26" */
export const fMesC = (am) => (am ? `${MES[+am.slice(5, 7) - 1]}/${am.slice(2, 4)}` : "—");
export const fMi = (v, d = 2) => (v == null || !Number.isFinite(v) ? "—" : "R$ " + nf(d).format(v / 1e6) + " mi");
export const DSEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export const diaSemana = (dia) => new Date(dia * DIA).getUTCDay();

/** Cores das séries lidas do CSS (do elemento dado: a folha A3 tem as suas, sempre do tema claro). */
export const COR = (el = document.documentElement) => { const cs = getComputedStyle(el); const v = (k) => cs.getPropertyValue(k).trim(); return { prev: v("--s-prev"), real: v("--s-real"), tend: v("--s-tend"), med: v("--s-med") }; };

/** Dica flutuante (mesmo elemento #dica dos gráficos): linhas [[rótulo, valor]], só texto. */
export function dica(e, titulo, linhas) {
  const d = $("#dica"); d.replaceChildren();
  const t = document.createElement("div"); t.className = "dica-t"; t.textContent = titulo; d.append(t);
  for (const [r, v] of linhas) {
    const l = document.createElement("div"); l.className = "dica-l";
    const b = document.createElement("b"); b.textContent = v; const s = document.createElement("span"); s.textContent = r;
    l.append(b, s); d.append(l);
  }
  d.hidden = false;
  const W = innerWidth, H = innerHeight, w = d.offsetWidth, h = d.offsetHeight;
  d.style.left = Math.min(W - w - 8, e.clientX + 14) + "px";
  d.style.top = (e.clientY + h + 20 > H ? e.clientY - h - 12 : e.clientY + 14) + "px";
}
export const esconderDica = () => { $("#dica").hidden = true; };

/** Cartão com previsto e realizado lado a lado (a, b = [rótulo, valor]) e uma linha de rodapé (HTML). */
export const cardDuplo = (titulo, a, b, rodape = "", cls = "") => `<div class="card kpi duplo ${cls}"><span class="l">${titulo}</span>
  <div class="par"><div><span class="l">${a[0]}</span><span class="v">${a[1]}</span></div><div><span class="l">${b[0]}</span><span class="v">${b[1]}</span></div></div>
  <span class="l">${rodape}</span></div>`;

/** Curva acumulada só onde ela existe: null antes do primeiro valor > 0 e depois do primeiro que chega ao total. */
export const aparar = (vals, total = 1) => {
  const i0 = vals.findIndex((v) => v > 1e-9), i1 = vals.findIndex((v) => v != null && v >= total * (1 - 1e-6));
  return vals.map((v, i) => (i0 < 0 || i < i0 || (i1 >= 0 && i > i1) ? null : v));
};
