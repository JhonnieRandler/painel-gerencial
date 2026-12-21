/* Registro fotográfico do A3: 3 fotos por semana (data de corte), guardadas em gerencial/painel/fotos/{corte}.
   A foto é reduzida no navegador (lado maior 1400 px, JPEG) para caber as 3 num documento só (limite ~1 MiB).
   Só quem edita (body[data-edita]) escolhe foto, escreve legenda e remove; o gerente só vê. */
import { $ } from "./util.js";

const LADO = 1400, MAX_B64 = 230_000;   // ~170 KB por foto: 3 fotos ficam abaixo do limite do documento

/** Lê um arquivo de imagem e devolve um data URL JPEG reduzido. */
export async function reduzirFoto(arquivo) {
  const bmp = await createImageBitmap(arquivo, { imageOrientation: "from-image" });
  let lado = LADO, url = "";
  for (let q = 0.85; ; q -= 0.08) {
    const k = Math.min(1, lado / Math.max(bmp.width, bmp.height));
    const c = Object.assign(document.createElement("canvas"), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    url = c.toDataURL("image/jpeg", q);
    if (url.length <= MAX_B64) break;
    if (q < 0.5) { lado = Math.round(lado * 0.8); q = 0.93; }   // ainda grande: diminui o tamanho e recomeça a qualidade
  }
  bmp.close();
  return url;
}

/** Liga as molduras do bloco de fotos à edição. fotos: [{img, legenda}] (3 posições); salvar(fotos) grava. */
export function ligarFotos(fotos, salvar) {
  const caixa = $(".rl-fotos"); if (!caixa || !document.body.dataset.edita) return;
  const F = [0, 1, 2].map((i) => ({ img: fotos[i]?.img || null, legenda: fotos[i]?.legenda || "" }));
  const gravar = async (fig, msg) => {
    fig.classList.add("salvando"); fig.dataset.msg = msg;
    try { await salvar(F); fig.dataset.msg = ""; } catch (e) { fig.dataset.msg = "Erro ao salvar: " + e.message; }
    fig.classList.remove("salvando");
  };
  caixa.classList.add("editavel");
  caixa.querySelectorAll("figure").forEach((fig, i) => {
    const quadro = fig.querySelector("div"), leg = fig.querySelector("figcaption");
    const entrada = Object.assign(document.createElement("input"), { type: "file", accept: "image/*", hidden: true });
    fig.append(entrada);
    quadro.title = "Clique para escolher a foto";
    quadro.onclick = () => entrada.click();
    entrada.onchange = async () => {
      const a = entrada.files[0]; entrada.value = ""; if (!a) return;
      fig.classList.add("salvando"); fig.dataset.msg = "Reduzindo a foto…";
      try { F[i].img = await reduzirFoto(a); } catch { fig.dataset.msg = "Não consegui abrir essa imagem."; fig.classList.remove("salvando"); return; }
      quadro.innerHTML = `<img src="${F[i].img}" alt="">`;
      if (!F[i].legenda) { leg.textContent = ""; leg.focus(); }
      await gravar(fig, "Salvando…");
    };
    leg.contentEditable = "plaintext-only";
    leg.dataset.vazio = "escreva a legenda";
    if (!F[i].legenda) leg.textContent = "";
    leg.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); leg.blur(); } };
    leg.onblur = () => { const t = leg.textContent.trim(); if (t !== F[i].legenda) { F[i].legenda = t; gravar(fig, "Salvando…"); } };
    const tirar = Object.assign(document.createElement("button"), { type: "button", className: "ft-tirar", title: "Tirar a foto", textContent: "×" });
    tirar.onclick = (e) => { e.stopPropagation(); F[i] = { img: null, legenda: "" }; quadro.innerHTML = ""; leg.textContent = ""; gravar(fig, "Salvando…"); };
    fig.append(tirar);
  });
}
