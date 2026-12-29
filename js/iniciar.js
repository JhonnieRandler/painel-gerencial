/* Carregador do Painel Gerencial.
   1. lê a sessão de login (mesma conta e mesma lista de acessos dos outros controles da obra);
   2. só administrador (edita) e gerente (só lê) seguem: os demais veem apenas o aviso de acesso restrito e NADA é lido do banco;
   3. lê o índice das semanas publicadas e abre o app (js/app.js).
   A página só decide o que mostra: as regras do Firestore recusam no servidor qualquer leitura da coleção
   "gerencial" para quem não é administrador ou gerente, e qualquer gravação de quem não é administrador. */
import { ligarAnalytics } from "../../controles/firebase/firebase-init.js";
import { lerSessao } from "../../controles/js/sessao.js";
import "../../controles/js/teclado.js";
import { celular } from "../../controles/js/celular.js";
import { montar as montarConta } from "../../controles/js/conta.js";

const aviso = (msg) => { const el = document.getElementById("sk-texto"); if (el) el.textContent = msg; };
// tema claro/escuro (mesma chave dos outros controles)
document.getElementById("btnTema").onclick = () => {
  const el = document.documentElement;
  const escuro = el.dataset.theme ? el.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  el.dataset.theme = escuro ? "light" : "dark";
  try { localStorage.setItem("dragagem.tema", el.dataset.theme); } catch (e) {}
  window.dispatchEvent(new Event("tema"));
};

const uso = () => celular({ abas: ["painel", "prog", "wla", "relatorio"], curto: { relatorio: "A3" }, tabelas: { "#tMarcos": 0, "#tImpacto": 0, "#wAbertas": 0, "#wAtiv": 0, "#fiQuadro": 0, "#efCfg": 0, "#efFuncoes": 0,
  "#anCfg": 0, "#anCrit": 0, "#anMarcos": 0, "#anHist": 0, "#fLista": 0, "#fSemanas": 0, "#fProgs": 0, "#fDocs": 0 } });
async function iniciar() {
  // modo de teste: só no próprio computador (localhost) e com ?teste — dados na memória, nada no Firebase
  if (/^(localhost|127\.)/.test(location.hostname) && new URLSearchParams(location.search).has("teste")) {
    document.body.dataset.modo = "admin";
    const leitura = new URLSearchParams(location.search).has("leitura");   // ?teste&leitura simula o gerente
    if (!leitura) document.body.dataset.edita = "1";
    document.getElementById("conta").innerHTML = `<b class="pill run">modo de teste${leitura ? " (gerente, só leitura)" : ""} — nada é gravado</b>`;
    const G = await import("../firebase/memoria.js");
    document.getElementById("app").hidden = false;
    await (await import("./app.js")).iniciar({ G, indice: null, ses: { email: "teste" } });
    uso();
    document.getElementById("carregando").hidden = true;
    return;
  }
  aviso("Verificando o acesso…");
  const ses = await lerSessao();
  window.SESSAO = ses;
  montarConta(ses, { semAcesso: "nenhum neste painel",
    entrar: "Entre com a sua conta Google. Este painel é restrito aos administradores e gerentes (a mesma lista de acessos dos outros controles da obra)." });
  const fim = () => { { const c = document.getElementById("carregando"); c.classList.add("sai"); setTimeout(() => (c.hidden = true), 400); } document.body.classList.add("pronto"); };

  if (!ses.gerencial) {
    document.body.dataset.modo = "bloqueado";
    const b = document.getElementById("bloqueio"); b.hidden = false;
    const entrar = document.getElementById("btnEntrar"), blq = document.getElementById("blqEntrar");
    if (entrar) blq.onclick = () => entrar.click(); else blq.hidden = true;   // já logado sem acesso: não há o que entrar
    if (ses.email) document.getElementById("bloqueioTxt").textContent =
      `A conta ${ses.email} não tem acesso a este painel. Peça a um administrador a marcação "Painel Gerencial" na lista de acessos.`;
    if (ses.erro) {                                   // a rede falhou: não dá para dizer que a pessoa não tem acesso
      b.querySelector("h2").textContent = "Falha de conexão";
      document.getElementById("bloqueioTxt").textContent = "Não foi possível conferir o seu acesso. Verifique a internet e tente de novo.";
      blq.hidden = false; blq.textContent = "Tentar de novo"; blq.onclick = () => location.reload();
    }
    fim();
    return;
  }
  document.body.dataset.modo = "admin";
  if (ses.papel === "admin") document.body.dataset.edita = "1";
  aviso("Carregando dados…");
  const G = await import("../firebase/gerencial.js");
  G.definirAutor(ses.email);
  let indice;
  try { indice = await G.lerIndice(); }
  catch (e) {
    if (e.code !== "permission-denied") throw e;
    const b = document.getElementById("bloqueio"); b.hidden = false;
    b.querySelector("h2").textContent = "Regras do Firestore desatualizadas";
    document.getElementById("bloqueioTxt").textContent = (ses.papel === "admin" ? "Você é administrador" : "Você tem acesso ao Painel Gerencial") + ", mas o banco ainda recusa a coleção \"gerencial\". "
      + "Publique o arquivo firebase/firestore.rules do repositório controles no console do Firebase (Firestore Database › Regras) e recarregue.";
    fim();
    return;
  }
  document.getElementById("app").hidden = false;
  await (await import("./app.js")).iniciar({ G, indice, ses });
  uso();
  fim();
  ligarAnalytics().catch(() => {});
}

iniciar().catch((e) => {
  console.error(e);
  const el = document.getElementById("carregando");
  el.hidden = false;
  el.innerHTML = "<div class=\"sk-erro\"></div>";
  el.firstChild.textContent = "Erro ao abrir: " + String(e.message || e) + ". Recarregue a página; se continuar, avise o administrador.";
});
