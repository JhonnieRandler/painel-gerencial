# Painel Gerencial — Consórcio Santa Dulce

Painel **restrito aos administradores**, no formato do relatório gerencial semanal (OPR A3): avanço físico
semanal e acumulado, curva S, avanço por EAP com faróis, marcos e as atividades que mais pesam no desvio.

Página única, sem build. Dados no **Firebase** (projeto `otws-csd`), o mesmo dos outros controles: mesmo
login Google e mesma lista de acessos (`acessos/{e-mail}`). Não aparece na página de controles.

## Segurança

- Sem login, ou com papel diferente de `admin`, a página mostra só "Acesso restrito" e **não lê nada** do banco.
- Quem protege de verdade são as regras (`firebase/firestore.rules`): a coleção `gerencial` fica fora de
  `controles` e só administradores leem e gravam. O arquivo é **igual** nos três repositórios
  (controle-dragagem, controle-estacas e este) — alterou um, copie para os outros.
- O código pode ficar num repositório público; **os dados nunca entram no repositório** (`.gitignore`
  barra CSV, XLSX, XLSM, PDF). Os arquivos de origem ficam em `C:\Projetos\Avanco\gerencial`.

## Rotina semanal (aba **Fechar semana**)

1. Exporte do P6 os mesmos CSV do Power BI: `Activities`, `WBS`, `Project_EPS`, `Resources`,
   `fQuantidades_Real` e `fQuantidades_Tendencia` (o `fQuantidades_Previsto` só quando a linha de base mudar).
2. Junte a **programação semanal** da semana que começa (`CSD-PROGRAMACAO_SEMANAL-Sxx.xlsx`) e, se tiver, a da
   semana que terminou com "Concluída? (S/N)" e a causa preenchidas: é ela que dá o PPC.
3. Se o BM do mês fechou, junte a **Medição Cliente.xlsm** (só as abas RESUMO e CAPEX são lidas). Junte também a
   **apropriação diária** mais recente (`APROPRIACAO_DIARIA_CSD_aaaammdd.xlsx`, que já é acumulada). O
   `HISTOGRAMA_PREVISTO_MO_rev2.csv` (proposta, transcrita do PDF) vai só uma vez, ou quando a proposta mudar.
4. Arraste todos de uma vez. Cada arquivo é reconhecido pelo conteúdo (a planilha só é aberta no navegador).
5. **Processar** mostra data de corte, semana, LB, realizado, a programação e o PPC, com avisos. Confira.
6. **Publicar** grava o cronograma vigente (substitui o anterior), o retrato da semana (fica para sempre) e a
   programação (uma por semana, pelo início do período; reenviar a mesma semana substitui).

Dá para enviar só a programação, o BM ou a apropriação (sem os CSV): o cronograma e o retrato não mudam.

### Financeiro e efetivo

- **Financeiro:** a LB e o físico realizado em R$ saem do P6 (recurso de peso, por mês). O medido sai do quadro de
  faturamento do BM, e a projeção sai do CAPEX replanejado (meses depois do último BM). "A medir" = físico − medido.
  A aba mostra o último BM com competência até o mês do corte.
- **Efetivo:** presentes por dia vêm do "RESUMO DIÁRIO" de cada aba da apropriação. A classe MOI/MOD/terceirizado
  vem da seção (Gerência, Engenharia, Administração, Integração = MOI; Terceirizados, Lancha, Rebocadores =
  terceirizados; Afastados fora). O histograma MOD soma MOD próprio + terceirizados. Nomes de pessoas nunca são
  guardados. A comparação por função casa os nomes sem acento e sem "noturno".

### Programação semanal e PPC

- Abas lidas: as visíveis com o cabeçalho "ID 6WLA … Atividade". Período de 7 dias = semana (W0); de 14 = W1–W2.
  Abas ocultas são ignoradas. Linhas sem datas são o pacote das linhas de baixo (não contam no PPC).
- PPC = concluídas (S) ÷ atividades com algum dia dentro da semana. Sem nenhum S/N preenchido fica "não apurado".
  A planilha conta também as linhas de pacote em "Atividades na lista" (23 na S22); o painel conta 19.
- O ID P6 liga cada linha ao cronograma: o painel marca as do caminho crítico.

## Dados no Firestore

```
gerencial/painel                 índice: última semana e resumo de cada semana publicada
  retratos/{aaaa-mm-dd}          retrato da data de corte (KPIs, curvas por EAP até o nível 3, marcos, impacto e a
                                 janela de 4 meses: atividades da semana de referência até corte + 122 dias)     ~220 KB
  cronograma/meta + partes       cronograma vigente completo: atividades e quantidades SEMANAIS de todos os
                                 recursos (previsto, real, tendência)                                            ~1 MB
  programacoes/{aaaa-mm-dd}      programação semanal (início do período): W0, W1–W2, S/N, causas    ~30 KB
  medicoes/{aaaa-mm}             BM da competência: quadro de faturamento, resumo e CAPEX por pacote    ~9 KB
  efetivo/apropriacao            contagens diárias e por função/mês (sem nomes)                         ~32 KB
  efetivo/histograma             histograma previsto da proposta (MO por função e mês)                  ~8 KB
  publicacoes/{auto}             histórico de publicações (quem, quando, quais arquivos)
```

## Cálculos

- Avanço físico ponderado pelo recurso `OTWS_AVFIS_POND` (Ponderador OTWS; soma = valor do contrato), como no Power BI.
- Semanas de domingo a sábado (como a programação semanal); semana 1 = a do início do cronograma (12/07/2026).
  A data de corte do P6 é um domingo; a semana de referência é a última fechada (corte 06/12/2026 = S21).
- Tendência acumulada = realizado até o corte + tendência do P6 depois dele.
- Desvio relativo = realizado ÷ previsto − 1; Peso × desvio = peso do grupo × desvio relativo acumulado
  (as mesmas colunas do relatório OPR).

## Organização

```
index.html              página
css/base.css            estilos comuns dos controles (cópia do Controle de Estacas)
css/app.css             estilos do painel
js/iniciar.js           login e acesso; abre o app só para administradores
js/conta.js             botão Entrar / conta (cópia do Controle de Estacas)
js/p6.js                leitura dos CSV do P6 -> cronograma compacto (semanal)
js/calculos.js          cronograma -> retrato da semana (inclui a janela de 4 meses)
js/programacao.js       leitura da planilha de programação semanal (SheetJS, carregada só quando precisa) e PPC
js/medicao.js           leitura da Medição Cliente (RESUMO e CAPEX)
js/efetivo.js           leitura da apropriação diária e do histograma previsto (CSV)
js/visoes2.js           telas: Financeiro e Efetivo
js/util.js              formatação comum
js/graficos.js          gráficos SVG (curva S e colunas semanais)
js/app.js               telas: Painel e Fechar semana
js/visoes.js            telas: Programação (PPC, restrições, causas, grade de dias) e 4 meses (Gantt por EAP)
firebase/               firebase-init, conta, controles (iguais aos outros controles), gerencial.js (dados
                        deste painel), memoria.js (modo de teste) e firestore.rules
ferramentas/testar_p6.mjs   teste dos cálculos no Node: node ferramentas/testar_p6.mjs "<pasta dos CSV>"
```

## Teste local

Sirva `C:\Projetos\Avanco` (launch "obra", porta 8765) e abra `http://localhost:8765/painel-gerencial/?teste`:
modo de teste, sem login e sem Firebase — publicar grava só na memória da aba.

Ao publicar uma alteração no site, troque a versão `?v=` em `index.html` (importmap e links).

## Próximas fases

1. ✓ Cronograma, curva S, EAP, marcos · 2. ✓ Programação semanal (PPC) e visão de 4 meses ·
3. ✓ BM (financeiro) e histogramas (apropriação × proposta); faltam suprimentos (aguardando o mapa) e fotos ·
4. Frentes ligadas aos controles de dragagem e estacas e o modo relatório A3.
