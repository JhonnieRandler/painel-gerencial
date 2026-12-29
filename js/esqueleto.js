/* Miolo do esqueleto (moldura comum em controles/js/esqueleto.js): a primeira aba é o Relatório A3 no computador e as Curvas no
   celular; quem nunca entrou neste navegador cai no aviso de acesso restrito. O js/iniciar.js o esconde quando os dados chegam. */
(() => {
  const { cel, entrou, b, desenhar } = window.ESQ;
  const restrito = `<section class="bloqueio" style="display:flex;flex-direction:column;align-items:center">${b(56, 56, "border-radius:14px")}${b(150, 20, "margin-top:20px")}${b("80%", 12, "margin-top:20px")}${b("80%", 12, "margin-top:10px")}${b("60%", 12, "margin-top:10px")}${b(160, 40, "margin-top:28px")}</section>`;
  const curvas = `${b(150, 40, "margin-bottom:12px")}${[0, 1, 2, 3].map(() => `<div class="card sk-cel">${b("55%", 11)}<div class="sk-par">${b("100%", 22)}${b("100%", 22)}</div>${b("40%", 10)}</div>`).join("")}
    <div class="card">${b("60%", 14)}${b("100%", 300, "margin-top:12px")}</div>`;
  const a3 = `<section class="card sk-a3">${["cab", "sup", "curva", "marcos", "quadro", "fotos", "sem", "eap", "fin"].map((a) => b("100%", 0, `height:100%;grid-area:${a}`)).join("")}</section>`;
  desenhar(document.getElementById("carregando"), { rotulo: "Carregando o painel gerencial", titulo: 330, botoes: entrou ? [190, 82, 78] : [78], icones: entrou ? 2 : 1,
    abas: entrou ? [84, 45, 88, 42, 53, 70, 49, 152, 98] : null, barra: 5, corpo: !entrou ? restrito : cel ? curvas : a3 });
})();
