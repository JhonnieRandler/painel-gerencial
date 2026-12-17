/* Skeleton loader (igual ao dos outros controles): desenha o "esqueleto" da primeira aba (Relatório A3) enquanto
   o acesso e os dados carregam. Roda de forma síncrona logo após <div id="carregando">, já no tema salvo.
   O js/iniciar.js esconde o esqueleto quando os dados chegam (ou mostra o erro nele). */
(function () {
  const b = (w, h, extra = "") => `<span class="sk" style="width:${w};height:${h}px;${extra}"></span>`;
  document.getElementById("carregando").innerHTML = `
  <div class="esqueleto" aria-busy="true" aria-label="Carregando o painel gerencial">
    <header>
      <div style="flex:1;min-width:220px;display:flex;gap:12px;align-items:center">${b("40px", 40, "border-radius:10px;flex:none")}<div style="flex:1">${b("min(420px,80%)", 18)}${b("min(340px,60%)", 10, "margin-top:8px")}</div></div>
      <div style="display:flex;gap:8px">${b("170px", 30)}${b("58px", 30)}${b("64px", 30)}</div>
    </header>
    <main>
      <div class="sk-abas">${b("90px", 16)}${b("56px", 16)}${b("90px", 16)}${b("60px", 16)}${b("80px", 16)}${b("60px", 16)}${b("100px", 16)}</div>
      <section class="card sk-topo">${b("min(420px,60%)", 16)}${b("96px", 34)}</section>
      <section class="card sk-a3" style="margin-top:12px">
        ${b("100%", 34)}${b("100%", 0, "height:100%")}${b("100%", 0, "height:100%")}${b("100%", 0, "height:100%")}${b("100%", 120)}
      </section>
      <p class="sk-texto" id="sk-texto">Carregando…</p>
    </main>
  </div>`;
})();
