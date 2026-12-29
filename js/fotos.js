/* Registro fotográfico do A3: 3 fotos por semana (data de corte), guardadas em gerencial/painel/fotos/{corte}.
   A foto é reduzida no navegador (lado maior 1400 px, JPEG) para caber as 3 num documento só (limite ~1 MiB).
   Só quem edita (body[data-edita]) escolhe foto (clicando, arrastando ou colando com Ctrl+V), escreve legenda e remove; o gerente só vê. */
import { $ } from "./util.js";

const LADO = 1400, MAX_B64 = 230_000;   // ~170 KB por foto: 3 fotos ficam abaixo do limite do documento

/** Lê um arquivo de imagem e devolve um data URL JPEG reduzido. */
export async function reduzirFoto(arquivo) {
  const bmp = await createImageBitmap(arquivo, { imageOrientation: "from-image" });
  let lado = LADO, url = "";
  for (let q = 0.85; ; q -= 0.08) {
    const k = Math.min(1, lado / Math.max(bmp.width, bmp.height));
    const c = Object.assign(document.createElement("canvas"), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
    const x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);      // JPEG não tem transparência: sem isso, o fundo sairia preto
    x.drawImage(bmp, 0, 0, c.width, c.height);
    url = c.toDataURL("image/jpeg", q);
    if (url.length <= MAX_B64) break;
    if (q < 0.5) { lado = Math.round(lado * 0.8); q = 0.93; }   // ainda grande: diminui o tamanho e recomeça a qualidade
  }
  bmp.close();
  return url;
}

const imagens = (dt) => [...(dt?.files || [])].filter((a) => a.type.startsWith("image/"));
let colar = null;                 // o Ctrl+V da folha que está na tela
document.addEventListener("paste", (e) => colar?.(e));

/** Liga as molduras do bloco de fotos à edição. fotos: [{img, legenda}] (3 posições); salvar(fotos) grava. */
export function ligarFotos(fotos, salvar) {
  const folhas = $("#rlFolhas"); colar = folhas.ondragover = folhas.ondragleave = folhas.ondrop = null;      // quem só vê não recebe nada
  const caixa = $(".rl-fotos"); if (!caixa || !document.body.dataset.edita) return;
  const F = [0, 1, 2].map((i) => ({ img: fotos[i]?.img || null, legenda: fotos[i]?.legenda || "" }));
  const gravar = async (fig, msg) => {
    fig.classList.add("salvando"); fig.dataset.msg = msg;
    try { await salvar(F); fig.dataset.msg = ""; } catch (e) { fig.dataset.msg = "Erro ao salvar: " + e.message; }
    fig.classList.remove("salvando");
  };
  const figs = [...caixa.querySelectorAll("figure")], ocupada = (i) => F[i].img || figs[i].classList.contains("salvando");
  const colocar = async (i, a) => {
    if (F[i].img && !confirm(`Substituir a foto ${i + 1}${F[i].legenda ? ` ("${F[i].legenda}")` : ""}? A atual será apagada.`)) return;
    const fig = figs[i], quadro = fig.querySelector("div"), leg = fig.querySelector("figcaption");
    fig.classList.add("salvando"); fig.dataset.msg = "Reduzindo a foto…";
    try { F[i].img = await reduzirFoto(a); } catch { fig.dataset.msg = "Não consegui abrir essa imagem."; fig.classList.remove("salvando"); return; }
    quadro.innerHTML = `<img src="${F[i].img}" alt="" draggable="false">`;
    if (!F[i].legenda) { leg.textContent = ""; leg.focus(); }
    await gravar(fig, "Salvando…");
  };
  const avisar = (msg) => { figs[0].dataset.msg = msg; setTimeout(() => { if (figs[0].dataset.msg === msg) figs[0].dataset.msg = ""; }, 5000); };
  /** Arrastadas ou coladas: a primeira vai na moldura indicada, as outras nas vazias; foto que já está lá só sai se foi indicada. */
  const receber = async (arqs, alvo) => {
    const vagas = [0, 1, 2].filter((i) => i !== alvo && !ocupada(i)), onde = alvo >= 0 ? [alvo, ...vagas] : vagas;
    if (!onde.length) return avisar("As 3 molduras já têm foto. Aponte a que quer trocar.");
    for (const [k, a] of arqs.slice(0, onde.length).entries()) await colocar(onde[k], a);      // uma de cada vez: todas vão para o mesmo documento
    if (arqs.length > onde.length) avisar(`Só ${onde.length === 1 ? "coube 1 foto" : `couberam ${onde.length} fotos`}.`);
  };
  colar = (e) => {
    if (!caixa.offsetParent || e.target.closest?.("input,textarea,dialog")) return;
    const arqs = imagens(e.clipboardData); if (!arqs.length || (e.target.closest?.("figcaption") && e.clipboardData.getData("text/plain"))) return;
    e.preventDefault();
    const m = figs.findIndex((f) => f.matches(":hover")), cheias = figs.every((_, i) => ocupada(i));
    receber(arqs, m >= 0 && (cheias || !ocupada(m)) ? m : -1);
  };
  const realcar = (alvo) => figs.forEach((f) => f.classList.toggle("sobre", f === alvo));
  folhas.ondragover = (e) => { if (!e.dataTransfer.types.includes("Files")) return; e.preventDefault(); realcar(e.target.closest("figure")); };
  folhas.ondragleave = (e) => { if (!folhas.contains(e.relatedTarget)) realcar(null); };
  folhas.ondrop = (e) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault(); realcar(null);
    const arqs = imagens(e.dataTransfer);
    arqs.length ? receber(arqs, figs.indexOf(e.target.closest("figure"))) : avisar("Esse arquivo não é uma imagem.");
  };
  caixa.classList.add("editavel");
  figs.forEach((fig, i) => {
    const quadro = fig.querySelector("div"), leg = fig.querySelector("figcaption");
    const entrada = Object.assign(document.createElement("input"), { type: "file", accept: "image/*", hidden: true });
    fig.append(entrada);
    quadro.title = "Clique para escolher a foto, arraste uma imagem para cá ou cole com Ctrl+V";
    const img = quadro.querySelector("img"); if (img) img.draggable = false;      // arrastar a própria foto não a duplica
    quadro.onclick = () => entrada.click();
    entrada.onchange = () => { const a = entrada.files[0]; entrada.value = ""; if (a) colocar(i, a); };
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
