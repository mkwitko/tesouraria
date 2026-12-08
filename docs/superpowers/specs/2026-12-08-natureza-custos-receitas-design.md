# Custos e receitas por natureza: fixo, recorrente e extraordinário

Status: implementado em 2026-12-08 (branch feat/natureza), exceto a Parte 6: o usuário decidiu (2026-12-08) que não haverá IA dentro do sistema; a configuração com IA é feita conversando com o Claude Code, fora do painel. O assistente, a rota `/ai/config` e o `aiLog` foram removidos.
Estende: `2026-12-07-orcamento-e-simplificacao-design.md` (áreas, Orçamento, Futuro, Histórico, slides v3).

## Intenção

O tesoureiro quer **entender custos e receitas em todas as suas esferas**, mostrar isso a todos (diretoria, assembleia, leigos) e **projetar o futuro**. A pergunta que motivou: "quanto sobra por mês se não houver coisas extraordinárias?", com a meta de **R$ 5 mil limpos por mês** (hoje a sobra normal projetada é ~R$ 4 mil).

Análise feita fora do sistema (planilha `Projecao-Tesouraria-2026-2027.xlsx`, 34 balancetes) mostrou que a mistura de natureza esconde o resultado: obra, manutenção predial, taxas municipais, cartão (sorteios) e doações distorcem o mês. O usuário quer **ligar e desligar as naturezas** nos gráficos (só fixos, só recorrentes, fixos + recorrentes, e assim por diante).

## Objetivos

1. Cada área tem uma **natureza**: `fixo`, `recorrente`, `planejado` (extraordinário previsto, como uma obra) ou `imprevisto` (extraordinário que não se previu), nos dois lados (entradas e saídas), editável em Configurações.
2. **Histórico** ganha gráficos mensais empilhados por natureza (saídas e entradas), com botões para marcar quais naturezas aparecem, total e média mensal do que está marcado, e a **sobra do que está marcado**.
3. **Meta de sobra limpa** (padrão R$ 5.000/mês, editável) aparece como linha nos gráficos e como "falta X por mês" no Futuro.
4. **Futuro** projeta os próximos 12 meses por natureza (realizado + projetado), com o extraordinário vindo do orçamento do ano.
5. **Apresentação v3** ganha um slide só com agregados: "fixo, recorrente e extraordinário" e a projeção.

## Não objetivos

- Biblioteca de gráficos nova. **Regra do usuário (2026-12-08): só recharts**, sempre. Nada de lightweight-charts nem outra dependência de gráfico.
- Classificar item a item o cartão de crédito (Mercado Livre etc.): o cartão é uma área extraordinária inteira (sorteio de cotas ou obra, segundo a diretoria).
- Cadastro de compromissos/parcelas: parcelas já contratadas entram no orçamento da área do cartão, mês a mês.
- Qualquer escrita no Real Valor; o painel segue somente leitura.

## Antiobjetivos

- Total do gráfico diferente do Orçamento, do Futuro ou do slide: uma só função de cálculo.
- Fundos e repasses (fundos de Participação, Saúde, Ambiental, Beneficente, Regional, Casa da União, Novo Encanto) sumirem ou distorcerem a sobra. Seguem como área própria, fora das três naturezas; o gráfico tem um interruptor "mostrar repasses" desligado por padrão.
- Gráfico que precisa de explicação longa; nome, inicial ou valor individual de sócio em tela ou slide.

## Abordagens consideradas

- **A. recharts, barras empilhadas + botões (escolhida pelo usuário).** Já instalado, mesmo visual, funciona em slides e PDF.
- B. lightweight-charts (TradingView): feita para preços, sem barras empilhadas verificadas, licença exige atribuição, dependência nova. Descartada.
- C. Híbrido (recharts + linha em lightweight-charts): ganho pequeno, mesmo custo de B. Descartada.

## Decisões

**Natureza por área (campo novo `nature` em `Area`, padrão abaixo; áreas salvas sem o campo recebem o padrão).**

| Natureza | Saídas | Entradas |
|---|---|---|
| Fixo | contas da casa (energia, internet, contador, sistema do Real Valor), tarifa bancária | mensalidade (líquida) |
| Recorrente | alimentação (com Adiantamento Organ), limpeza e consumo, combustível, preparo e plantio, departamentos, eventos e festividades | dízimos, bazar, cantina, encontros, festividades, preparo e plantio, outras de associados |
| Planejado (extraordinário) | obras e bens, cartão de crédito (sorteio/obra), promoções | contribuição de obra, promoções (cotas) |
| Imprevisto (extraordinário) | manutenção predial, taxas municipais, doações e beneficência, outras despesas | doações |

Chamada minha, a ajustar: eventos e festividades como **recorrente** (como na planilha); o usuário pode mudar em Configurações.

**Divisão de áreas** (o maior prefixo vence em `areaOf`, então basta ajustar `DEFAULT_AREAS`; áreas salvas migram como a do Adiantamento Organ):
- Saídas: `2.1.1.04.0001` (Taxas Diversas = fatura do cartão) vira área "Cartão de crédito" extraordinária; `2.1.1.04.0002` (tarifa) fica em Taxas e tarifas, fixa. `2.1.1.03.0018` (manutenção predial) vira "Manutenção predial", extraordinária; `2.1.1.03.0019` (manutenção de sistemas) vai para Contas da casa.
- Entradas: `1.1.1.01.0002` (doações) separa de dízimos; `1.1.1.03.0004` (promoções) separa de Eventos e vendas.

**Gráficos (no Histórico, recharts).**
- Dois gráficos de barras empilhadas por mês: Saídas e Entradas, uma cor por natureza (quatro), botões "Fixo / Recorrente / Planejado / Imprevisto" ligam e desligam (atalho "Extraordinário" marca os dois últimos); "Repasses" desligado por padrão.
- Texto de apoio: total e média mensal do que está marcado; sobra do que está marcado (entradas − saídas marcadas); linha da meta de sobra limpa sobre o gráfico de sobra.
- Estado dos botões e do período na URL (`?n=fixo,recorrente&p=12`), para a tesouraria mandar a mesma visão a outras pessoas. Chamada minha.
- Mês prévio entra, marcado como prévio no tooltip (mesmo critério de "Entrou e saiu por mês"). Chamada minha.
- Lista acessível dos números sob cada gráfico (`<details>`), como já é feito.

**Meta e projeção.**
- `metaSobraCents` fica no documento `budgets/{ano}` (padrão R$ 5.000), ao lado de `metaObra`.
- Futuro: barras empilhadas (realizado dos últimos meses + projetado de 12 meses) por natureza; fixo e recorrente vêm do orçamento; planejado vem do que foi orçado nas áreas planejadas (parcelas do cartão entram aí); imprevisto projetado usa o percentual de imprevistos que o orçamento já tem. Frase-resumo: "Sobra normal projetada R$ X por mês; falta R$ Y para a meta de R$ 5 mil."
- A sobra normal = entradas fixas e recorrentes − saídas fixas e recorrentes, sem repasses, sem planejado e sem imprevisto. A tela mostra também a sobra depois do imprevisto (percentual do orçamento), para não prometer o que um conserto pode levar.

**Slide v3.** Um slide novo "Como se divide o que entra e o que sai": barras empilhadas das saídas dos últimos 12 meses por natureza e a frase da sobra normal média realizada. O slide e o snapshot carregam só saídas por natureza mais a frase (entradas omitidas por privacidade, pois uma natureza como imprevisto pode revelar um doador único). Só agregados; áreas com menos de 5 contribuintes seguem a regra de agrupamento da v3.

## Dados conhecidos

- O Real Valor lançou a tarifa bancária de set/26 (R$ 77,70) como Taxas Diversas; aparece em "Cartão". Efeito pequeno; fica como observação, não corrigimos o dado.
- Meses antigos sem código usam `resolveLegacyBundle`; a natureza segue a área resolvida; linhas sem código caem em "Outras" do lado (imprevisto, nas saídas; recorrente, nas entradas). Chamada minha.

## O que fica para quem constrói

Nomes de arquivos e funções (`natureOf`, `byNature`), formato exato das cores (usar `CHART`), migração das áreas salvas, testes (unidade da natureza e da soma por natureza, E2E dos botões), docs, e checagem de design (meta ≥ 36/40, fluxo impeccable).

## Partes

1. Domínio: natureza por área, divisão de áreas, migração, série mensal por natureza, testes.
2. Histórico: gráficos empilhados + botões + URL; Configurações: seletor de natureza por área.
3. Futuro e meta: `metaSobraCents`, projeção por natureza, frase "falta X para a meta".
4. Slide v3.
5. Sugestão pelo histórico (sem custo).
6. Assistente de configuração com o Claude.

## Configuração pela IA

Decisão do usuário (2026-12-08): **a IA pode propor e executar** mudanças de configuração sem confirmação prévia, porque o painel é só de visualização (não movimenta dinheiro nem escreve no Real Valor). O invariante "IA nunca aprova, paga ou transfere" segue valendo e não é tocado: só configuração do painel muda. Custo do Claude por uso aceito pelo usuário ("pode fazer tudo").

O que a IA pode mudar (e nada além): natureza de uma área; mover uma conta de área; criar/renomear área; orçamento de uma área num mês ou numa faixa de meses (ex.: parcela de R$ 630 do cartão de nov/26 a jul/27); percentual de imprevistos; meta de sobra limpa; meta de obra.

**Parte 5 — Sugestão pelo histórico.** Botão "Sugerir naturezas" em Configurações. Regras sobre os meses fechados de cada área (12 últimos): valor presente em ≥ 10 meses e variação baixa → fixo; presente em ≥ 8 meses → recorrente; poucos meses com valores altos → imprevisto; áreas de obra/bens e contribuição de obra → planejado. Cada sugestão traz o motivo em uma frase. Aplica de uma vez; mostra o que mudou e "Desfazer".

**Parte 6 — Assistente.** Caixa de texto em Configurações (e atalho no Orçamento): "o que você quer ajustar?".
- O app manda ao Worker existente (`tesouraria-files`, já autenticado por token Firebase e lista de e-mails) o pedido e um **resumo agregado**: áreas, natureza, contas por área com nome e média mensal, orçamento do ano, metas. **Nunca** nomes, recibos ou valores de sócio.
- Rota nova `POST /ai/config` chama a API do Claude com ferramentas que espelham a lista acima; devolve as operações e uma frase explicando.
- O app valida cada operação (mesmos validadores de `parseAreas`/`parseBudget`), **aplica direto** no Firestore, guarda a versão anterior (desfazer um passo, como o Orçamento já faz) e grava registro de auditoria (quem pediu, o texto, as operações, a hora).
- Chave da API como segredo do Worker (`ANTHROPIC_API_KEY`), configurada pelo usuário; sem chave, a caixa avisa e a Parte 5 continua funcionando.
- Modelo e parâmetros: decididos no plano, consultando a documentação atual da API.
