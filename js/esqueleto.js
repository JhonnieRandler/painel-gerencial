/* Skeleton loader (igual ao dos outros controles): desenha o "esqueleto" da primeira aba (Relatório A3) enquanto
   o acesso e os dados carregam. Roda de forma síncrona logo após <div id="carregando">, já no tema salvo.
   O js/iniciar.js esconde o esqueleto quando os dados chegam (ou mostra o erro nele). */
(function () {
  const b = (w, h, extra = "") => `<span class="sk" style="width:${w};height:${h}px;${extra}"></span>`;
  document.getElementById("carregando").innerHTML = `
  <div class="esqueleto" aria-busy="true" aria-label="Carregando o painel gerencial">
    <header style="flex-direction:column;align-items:stretch;gap:12px">
      <div style="display:flex;gap:12px;align-items:center">${b("40px", 40, "border-radius:10px;flex:none")}<div style="flex:1">${b("min(340px,70%)", 18)}${b("min(620px,90%)", 10, "margin-top:8px")}</div></div>
      <div style="display:flex;gap:8px;align-items:center">${b("56px", 12)}${b("150px", 30)}${b("48px", 30)}${b("170px", 22, "border-radius:11px")}</div>
    </header>
    <main>
      <div class="card sk-abas">${b("72px", 14)}${b("50px", 14)}${b("84px", 14)}${b("56px", 14)}${b("70px", 14)}${b("52px", 14)}${b("92px", 14)}</div>
      <section class="card sk-rel">${b("min(220px,50%)", 16)}${b("min(560px,90%)", 12)}${b("72px", 34)}</section>
      <section class="card sk-a3">
        ${["cab", "sup", "curva", "marcos", "quadro", "fotos", "sem", "eap", "fin"].map((a) => b("100%", 0, `height:100%;grid-area:${a}`)).join("")}
      </section>
      <p class="sk-texto" id="sk-texto">Carregando…</p>
    </main>
  </div>`;
})();
