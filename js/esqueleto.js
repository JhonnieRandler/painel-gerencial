/* Skeleton loader (igual ao dos outros controles): desenha o "esqueleto" da primeira aba (Relatório A3) enquanto
   o acesso e os dados carregam. Roda de forma síncrona logo após <div id="carregando">, já no tema salvo.
   O js/iniciar.js esconde o esqueleto quando os dados chegam (ou mostra o erro nele). */
(function () {
  const b = (w, h, extra = "") => `<span class="sk" style="width:${w};height:${h}px;${extra}"></span>`;
  // celular: o painel abre nas Curvas (o A3 não cabe), então o esqueleto é o cabeçalho compacto + cartões + curva
  if (matchMedia("(max-width:700px)").matches) {
    document.getElementById("carregando").innerHTML = `
  <div class="esqueleto" aria-busy="true" aria-label="Carregando o painel gerencial">
    <header style="flex-direction:column;align-items:stretch;gap:8px">
      <div style="display:flex;gap:10px;align-items:center">${b("32px", 32, "border-radius:8px;flex:none")}${b("140px", 16)}</div>
      <div style="display:flex;gap:6px;align-items:center">${b("auto", 34, "flex:1")}${b("34px", 34, "flex:none")}${b("34px", 34, "flex:none")}${b("34px", 34, "flex:none")}${b("44px", 34, "flex:none")}</div>
    </header>
    <main>
      <div class="card sk-abas">${b("72px", 14, "flex:none")}${b("50px", 14, "flex:none")}${b("84px", 14, "flex:none")}${b("56px", 14, "flex:none")}</div>
      ${b("118px", 34, "display:block;margin-bottom:12px")}
      ${[0, 1, 2, 3].map(() => `<div class="card sk-cel">${b("55%", 11)}<div class="sk-par">${b("100%", 22)}${b("100%", 22)}</div>${b("40%", 10)}</div>`).join("")}
      <div class="card">${b("60%", 14)}${b("100%", 300, "display:block;margin-top:12px")}</div>
      <p class="sk-texto" id="sk-texto">Carregando…</p>
    </main>
  </div>`;
    return;
  }
  document.getElementById("carregando").innerHTML = `
  <div class="esqueleto" aria-busy="true" aria-label="Carregando o painel gerencial">
    <header style="flex-direction:column;align-items:stretch;gap:12px">
      <div style="display:flex;gap:12px;align-items:center">${b("40px", 40, "border-radius:10px;flex:none")}<div style="flex:1">${b("min(340px,70%)", 18)}${b("min(620px,90%)", 10, "margin-top:8px")}</div></div>
      <div style="display:flex;gap:8px;align-items:center">${b("56px", 12)}${b("150px", 30)}${b("82px", 30)}${b("48px", 30)}${b("170px", 22, "border-radius:11px")}</div>
    </header>
    <main>
      <div class="card sk-abas">${b("72px", 14)}${b("50px", 14)}${b("84px", 14)}${b("56px", 14)}${b("70px", 14)}${b("52px", 14)}${b("92px", 14)}</div>
      <section class="card sk-a3">
        ${["cab", "sup", "curva", "marcos", "quadro", "fotos", "sem", "eap", "fin"].map((a) => b("100%", 0, `height:100%;grid-area:${a}`)).join("")}
      </section>
      <p class="sk-texto" id="sk-texto">Carregando…</p>
    </main>
  </div>`;
})();
