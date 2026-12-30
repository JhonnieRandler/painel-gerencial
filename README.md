# Painel Gerencial — Consórcio Santa Dulce

Painel **restrito aos administradores (editam) e gerentes (só leem)**, no formato do relatório gerencial semanal (OPR A3): avanço físico
semanal e acumulado, curva S, avanço por EAP com faróis, marcos e as atividades que mais pesam no desvio.

Página única, sem build. Dados no **Firebase** (projeto `otws-csd`), o mesmo dos outros controles: mesmo
login Google e mesma lista de acessos (`acessos/{e-mail}`). Não aparece na página de controles.

## Segurança

- Sem login, ou com papel diferente de `admin`, a página mostra só "Acesso restrito" e **não lê nada** do banco.
- Quem protege de verdade são as regras (`firebase/firestore.rules` do repositório `controles`): a coleção `gerencial` fica fora de
  `controles` e administradores leem e gravam, gerentes só leem. Há uma cópia só,
  para todos os sites.
- O código pode ficar num repositório público; **os dados nunca entram no repositório** (`.gitignore`
  barra CSV, XLSX, XLSM, PDF). Os arquivos de origem ficam em `C:\Projetos\Avanco\gerencial`.

## Rotina semanal (aba **Fechar semana**)

1. Exporte do P6 os mesmos CSV do Power BI: `Activities`, `WBS`, `Project_EPS`, `Resources`,
   `fQuantidades_Real` e `fQuantidades_Tendencia` (o `fQuantidades_Previsto` só quando a linha de base mudar).
2. Junte a **programação semanal** da semana que começa (`CSD-PROGRAMACAO_SEMANAL-Sxx.xlsx`) e, se tiver, a da
   semana que terminou com "Concluída? (S/N)" e a causa preenchidas: é ela que dá o PPC.
3. Se o BM do mês fechou, junte a **Medição Cliente.xlsm** (só as abas RESUMO e CAPEX são lidas). Junte também a
   **apropriação diária** mais recente (`APROPRIACAO_DIARIA_CSD_aaaammdd.xlsx`, que já é acumulada). O
   `HISTOGRAMA_PREVISTO_MO_rev2.csv` (proposta, transcrita do PDF) vai só uma vez, ou quando a proposta mudar. Quando o plano de suprimentos
   (`WS-F3-CON-ENG-PLC-SUP-PLS-…xlsm`) for atualizado, junte ele também: substitui o anterior.
4. Arraste todos de uma vez. Cada arquivo é reconhecido pelo conteúdo (a planilha só é aberta no navegador).
5. **Processar** mostra data de corte, semana, LB, realizado, a programação e o PPC, com avisos. Confira.
6. **Publicar** grava o cronograma vigente (substitui o anterior, a não ser que a semana seja mais antiga que a última), o retrato da semana (fica para sempre) e a
   programação (uma por semana, pelo início do período; reenviar a mesma semana substitui).

Dá para enviar só a programação, o BM ou a apropriação (sem os CSV): o cronograma e o retrato não mudam.

### Financeiro e efetivo

- **Financeiro:** a LB e o físico realizado em R$ saem do P6 (recurso de peso, por mês). O medido sai do quadro de
  faturamento do BM, e a projeção sai do CAPEX replanejado (meses depois do último BM). "A medir" = físico − medido.
  Basta a medição mais recente: o quadro dela traz todos os BMs anteriores, e o seletor mostra qualquer um. Os
  acumulados (pago, saldo contratual, saldo de adiantamento) são somados das linhas até o BM escolhido; no último
  BM eles batem com o quadro RESUMO da planilha.
- **Efetivo:** o histograma compara a proposta com os **contratados no último dia apropriado de cada mês**,
  contando os afastados (o mês corrente vai até o último dia enviado). A classe sai da seção: Gerência,
  Engenharia, Administração e Integração = MOI; Terceirizados, Lancha e Rebocadores = terceirizados; o resto = MOD.
  Afastados do consórcio herdam a classe da função; afastados terceirizados contam como terceirizados.
  MOD = próprio + terceirizados. Em **Funções: agrupar e classificar** (aba Efetivo) o usuário junta cargos
  parecidos numa linha só e define MOI ou MOD de cada linha; isso vale sobre a planilha e sobre a proposta
  (documento `efetivo/config`). Do resumo diário fica só o último dia enviado (presentes, afastados e HH). Nomes de pessoas nunca são guardados. A comparação por função casa os nomes sem acento e sem
  "noturno".

### Relatório A3, Curvas e programação

- **Relatório A3 (primeira aba):** duas folhas A3 deitadas no formato do OPR, sempre do contrato inteiro e sem
  nomes de arquivos ou de linha de base. Principais marcos de contrato (grupo "Principais Marcos de Contrato" da
  EAP de marcos). Folha 2: financeiro só com a curva previsto × medido e 3 cartões, histogramas, visão de
  4 meses em Gantt (marcos do período em cima, atividades importantes em barras), programação (PPC só quando
  apurado) e atividades que mais pesam no desvio. "Gerar PDF" baixa as duas folhas em A3 deitado.
- **Curvas:** indicadores (previsto e realizado no mesmo quadro), curva mensal no formato do BI ("Mês Fechado",
  valores em cada ponto, linha de corte na data do fim da semana) ou semanal, tabela LB/real/desvio das semanas,
  avanço semanal, tabela da EAP, marcos e atividades que mais pesam. O **recorte da EAP** (árvore com todos os
  níveis, combinando grupos) vale só para esta aba. A curva mensal sai do cronograma vigente (`qm`); em semanas
  antigas, do retrato (só o contrato).
- **Programação:** a coluna Concl. da semana tem S/N (e a causa do N); o PPC é recalculado na hora e "Salvar PPC"
  grava. Reenviar a planilha da mesma semana substitui as marcações pelas dela.
- Datas-resumo (semana, mês, período) mostram sempre o **último dia** — nada de "S22". Desvios em "%".
- Curvas acumuladas começam no primeiro valor e param ao chegar a 100% (`aparar` em js/util.js).
- Avanço por EAP: sem a coluna de peso; semana e acumulado com desvio (realizado − previsto) e desvio relativo.

## Dados no Firestore

```
gerencial/painel                 índice: última semana e resumo de cada semana publicada
  retratos/{aaaa-mm-dd}          retrato da data de corte (KPIs, curvas por EAP até o nível 3, marcos, impacto e a
                                 janela de 4 meses: atividades da semana de referência até corte + 122 dias)     ~220 KB
  cronograma/meta + partes       cronograma vigente completo: atividades e quantidades SEMANAIS de todos os
                                 recursos (previsto, real, tendência) e, do recurso de peso, por MÊS (qm) ~1,1 MB
  programacoes/{aaaa-mm-dd}      programação semanal (início do período): W0, W1–W2, S/N, causas    ~30 KB
  medicoes/{aaaa-mm}             BM da competência: quadro de faturamento, resumo e CAPEX por pacote    ~9 KB
  fotos/{aaaa-mm-dd}             3 fotos da semana (data de corte), JPEG reduzido, com legenda       ~500 KB
  efetivo/apropriacao            último dia + quadro do último dia de cada mês (sem nomes)              ~21 KB
  efetivo/histograma             histograma previsto da proposta (MO por função e mês)                  ~8 KB
  efetivo/config                 funções agrupadas e classe MOI/MOD definida pelo usuário               ~2 KB
  lookahead/{aaaa-mm-dd}         6WLA da reunião: semanas, funil, restrições abertas e atividades do horizonte
                                 (com ID no cronograma vigente: sem nome nem datas, lidos do cronograma)   ~130 KB
  projetos/{revNN}               controle de projetos da Engenharia, um por revisão da planilha (~60 KB); a de maior número manda:
                                 o resumo dos controles fica em controles/cronograma/cronograma/projetos
  notas/{aaaa-mm-dd}             pontos de atenção da semana (relatório A3)                              <1 KB
  publicacoes/{auto}             histórico de publicações (quem, quando, quais arquivos)
```

## Cálculos

- Avanço físico ponderado pelo recurso `OTWS_AVFIS_POND` (Ponderador OTWS; soma = valor do contrato), como no Power BI.
- Semanas iguais à coluna "Semana Obra" do Power BI (js/p6.js, `semanaDe`): domingo a sábado até 21/11/2026,
  22/11 a 29/11 como uma semana de 8 dias, e de 30/11/2026 em diante segunda a domingo. Semana 1 = 12/07/2026.
  A data de corte do P6 é um domingo e conta inteira, como a medida "Até Data Corte" do BI (o P6 lança realizado
  nela): corte 13/12/2026 = S22 (07/12 a 13/12).
- Tendência acumulada = realizado até o corte + tendência do P6 depois dele.
- Desvio relativo = realizado ÷ previsto − 1; Peso × desvio = peso do grupo × desvio relativo acumulado
  (as mesmas colunas do relatório OPR).

## Organização

```
index.html              página
../controles/           login, Firebase, regras, leitor de Excel e visual comuns a todos os sites (repositório controles)
css/app.css             estilos do painel
js/iniciar.js           login e acesso; abre o app para administradores (edição) e gerentes (só leitura; ?teste&leitura simula)
js/p6.js                leitura dos CSV do P6 -> cronograma compacto (semanal)
js/calculos.js          cronograma -> retrato da semana (inclui a janela de 4 meses)
js/programacao.js       leitura da planilha de programação semanal (SheetJS, carregada só quando precisa) e PPC
js/medicao.js           leitura da Medição Cliente (RESUMO e CAPEX)
js/suprimentos.js       leitura do plano de suprimentos (aba "PLC RevN" de maior revisão): etapas e necessidades
js/analise.js           análise do XER do P6 (DCMA 14 pontos sem os marcos, motor CPM, Monte Carlo); também é o Web Worker
js/visaoAnalise.js      aba Análise do cronograma (o XER fica no navegador; no Firebase só analises/<data date> e analises/config)
js/relatorioAnalise.js   relatório da análise em A3 (leitura em texto, DCMA, risco, críticas, marcos, premissas)
js/projetos.js          controle de projetos: leitura da planilha (aba RESUMO), mudanças e a aba Projetos
js/lookahead.js         6WLA: leitura da planilha de controle (00_Setup, atividades, restrições) e a aba 6WLA
js/efetivo.js           leitura da apropriação diária e do histograma previsto (CSV)
js/visoes2.js           telas: Financeiro e Efetivo (e o editor de funções/MOI/MOD)
js/esqueleto.js         skeleton loader da primeira aba enquanto o acesso e os dados carregam
js/recorte.js           recorte da EAP da aba Curvas (árvore, seleção, "está no recorte?")
js/curvas.js            cálculos do recorte (somar, curva mensal) e a tabela das semanas
js/modelos.js           modelos de curva da apresentação: grupos da EAP guardados pelo nome, só críticas, desvios
js/apresentacao.js      slides do PowerPoint (PptxGenJS 4.0.1, cópia em js/, licença MIT)
js/visaoApresentacao.js aba Apresentação: curvas (criar, editar, excluir, restaurar), slides extras, capa e gerar (da semana escolhida no topo)
js/resumoCelular.js     A3 resumido no celular
js/relatorio.js         relatório A3 (2 folhas) e o PDF (gerado em controles/js/relatorio.js)
js/fotos.js            registro fotográfico do A3: reduz a foto no navegador; quem edita clica na moldura
js/util.js              formatação comum
js/graficos.js          gráficos SVG (curva S e colunas semanais)
js/app.js               telas: Painel e Fechar semana
js/visoes.js            telas: Programação (PPC, restrições, causas, grade de dias) e 4 meses (Gantt por EAP)
firebase/               gerencial.js (dados deste painel) e memoria.js (modo de teste)
ferramentas/testar_p6.mjs   teste dos cálculos no Node: node ferramentas/testar_p6.mjs "<pasta dos CSV>"
ferramentas/testar_semanas.mjs  calendário de semanas (virada de 29/11/2026): node ferramentas/testar_semanas.mjs
ferramentas/testar_publicacao.mjs  publicação interrompida e semana antiga: node ferramentas/testar_publicacao.mjs
ferramentas/testar_analise.mjs  confere o motor do XER contra o gabarito do rev03: node ferramentas/testar_analise.mjs CRONOGRAMA.xer BASELINE.xer GABARITO.json
```

## Teste local

Sirva `C:\Projetos\Avanco` (launch "obra", porta 8765) e abra `http://localhost:8765/painel-gerencial/?teste`:
modo de teste, sem login e sem Firebase — publicar grava só na memória da aba.

Ao publicar uma alteração no site, troque a versão `?v=` em `index.html` (importmap e links).

## Próximas fases

1. ✓ Cronograma, curva S, EAP, marcos · 2. ✓ Programação semanal (PPC) e visão de 4 meses ·
3. ✓ BM (financeiro) e histogramas (apropriação × proposta); faltam suprimentos (aguardando o mapa) e fotos ·
4. Frentes ligadas aos controles de dragagem e estacas e o modo relatório A3.
