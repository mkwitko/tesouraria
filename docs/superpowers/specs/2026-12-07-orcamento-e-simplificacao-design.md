# Orçamento, capacidade de investimento e simplificação do painel

Status: aprovado pelo usuário em 2026-12-07.
Substitui, quando implementado: Projeção, Simulador e Sazonalidade (`2026-12-01-apresentacao-e-socios.md` Parte C), as abas de Sócios (Parte B) e os slides v2 (Parte A) como formato padrão de nova apresentação.

## Intenção

O painel cresceu para 11 telas e 8+ slides e ficou difícil de ler. O tesoureiro quer uma visão clara de **passado, presente e futuro**, e principalmente responder à pergunta da diretoria: **"dá para fazer obra sem atrapalhar o dia a dia?"**

Modelo mental do usuário: finanças de uma casa (só que de um núcleo religioso). Primeiro se garante o dia a dia (despesas recorrentes, não recorrentes, imprevistos); o que sobra é capacidade de investimento (obras). O orçamento de cada área é definido junto com a diretoria e precisa ser ajustável ao vivo.

Hoje não há obra definida: "queremos fazer, mas estamos sem capital". A tela de investimento mostra quanto dá para juntar e quando, e acompanha uma meta quando ela existir.

Público: o tesoureiro (admin, desktop) e a diretoria/assembleia, leigos, que veem os slides projetados. Gráficos simples, para leigos, são requisito explícito.

## Objetivos

1. **Orçamento por área**, ajustável, com valor sugerido pela média histórica e comparação orçado × realizado.
2. **Capacidade de investimento**: capital livre hoje (acima da reserva mínima) + sobra mensal orçada + projeção de quando haverá X para obra.
3. **App em 5 telas**: Hoje, Histórico, Orçamento, Futuro, Sócios (Importar e Configurações à parte).
4. **Sócios em uma lista**: em dia/atraso, regularidade, quanto doou.
5. **Slides para leigos**: onde estamos, de onde vem e para onde vai, como foi o ano, orçamento × realizado, para onde vamos.

## Não objetivos

- Movimentar dinheiro, lançar, aprovar ou pagar (ADR-007: painel somente leitura sobre o Real Valor). O orçamento é configuração do admin, como os cenários de hoje.
- Cadastro de projetos de obra com etapas, fornecedores ou cronograma. Só uma meta opcional (valor + nome).
- Portal de sócios ou envio de mensagens.
- Orçamento de receita por sócio.

## Antiobjetivos (falha mesmo funcionando)

- Números do Orçamento, do Futuro, do Hoje e dos slides que não batem entre si. Uma só fonte de cálculo.
- Repasses (fundos) escondidos ou distorcendo a sobra. Decisão do usuário (2026-12-07): os fundos **aparecem** nos totais, como entrada e como saída (área "Fundos e repasses" dos dois lados), para que todos vejam o dinheiro que passa pelo núcleo. A sobra para investimento não muda, porque o que entra e sai se anula, e a eventual diferença líquida aparece na própria área.
- Gráfico que exige explicação: leigo precisa entender sem legenda longa.
- Nome, inicial ou valor individual de sócio em slide.

## Achados nos dados (34 balancetes, jan/24–out/26)

Médias mensais de 2025, aproximadas:

- **Repasses (entram e saem)**: Fundo Participação, Saúde, Regional, Ambiental, Beneficente, Mensalidades Novo Encanto e Casa da União: ~R$ 3,2 mil/mês nos dois lados.
- **Receita própria**: Mensalidade ~R$ 5,8 mil; Doações ~R$ 0,5 mil; Outras de associados ~R$ 0,5 mil; Dízimos ~R$ 0,2 mil; contribuições com destino (Obra ~0,6; Preparo ~0,5; Festividades ~0,5; Eventos ~0,3; Alimentação ~0,1; Plantio ~0,05); administrativas (Bazar ~0,8; Cantina ~0,65; Promoções, Encontros).
- **Saídas do dia a dia**: Alimentação+Gás ~1,75; Manutenção (predial, máquinas, sistemas) ~1,67; Eventos/Encontros/Festividades ~1,4; contas da casa (energia, internet, contador) ~0,87; limpeza/consumo/combustível ~0,7; taxas ~0,6 (subindo em 2026); Preparo+Plantio ~0,4; Departamentos ~0,27.
- **Investimento**: Construções em Andamento + Edificações (2.1.1.07). Set–out/24 o saldo caiu de R$ 32 mil para R$ 2,7 mil por obra; em 2026 é a maior saída.
- **Problema na configuração atual**: `passThroughDespesaPrefixes = ['2.1.1.02']` trata o grupo inteiro "Despesas com Contribuições" como repasse, mas ele também contém Eventos/encontros (.0011), Departamentos (.0012), Doações (.0008) e Repasses (.0009), que são gasto próprio. Do lado da receita, `1.1.1.02` só tem fundos e está correto.
- Meses antigos (2024–2025) vêm sem código e são resolvidos para o plano atual por `resolveLegacyBundle` (mapa de nomes; alguns exigem escolha manual). O orçamento lê os códigos já resolvidos.

## Abordagens consideradas

- **A. Reorganizar em 5 telas sobre a lógica existente (escolhida pelo usuário)**: reusa `monthHealth`, `baseline`/`simulate` e `memberIndex`; o orçamento vira o cenário que o motor do simulador roda; telas e código antigos são removidos. Mais trabalho, resultado realmente simples, menos código no fim.
- **B. Acrescentar Orçamento e esconder telas**: rápido, mas mantém duas projeções e números divergentes. Descartada.
- **C. Orçamento em planilha importada**: não ajusta ao vivo com a diretoria. Descartada.

## Design

### 1. Áreas

Uma **área** agrupa contas folha do plano (por prefixo de código) e tem um **tipo**:

| Tipo | Áreas padrão (contas) |
|---|---|
| Repasse | Fundos e mensalidades de outros núcleos: 1.1.1.02.* e 2.1.1.02.0001–0007 |
| Receita própria | Mensalidades (1.1.1.01.0001); Doações e dízimos (.0002, .0003); Outras de associados (.0009); Contribuições com destino (.0004–.0007, .0010), cada uma ligada à sua área de despesa; Eventos e vendas (1.1.1.03.*) |
| Dia a dia | Alimentação (.0024 Alimentação, .0036 Gás); Manutenção (.0018 Predial, Máq. e Equip., .0019 Sistemas); Eventos e festividades (2.1.1.02.0011, 2.1.1.03.0029); Preparo e plantio (.0027 Preparo, Plantio); Contas da casa (.0001 Energia, .0005 Internet, .0014 Contador, .0012 Segurança); Limpeza e consumo (.0022, .0023, .0006 Combustível); Taxas e tarifas (2.1.1.04.*, Taxas Municipais); Departamentos (2.1.1.02.0012); Outras (resto de 2.1.1.03.*, 2.1.1.02.0008/0009) |
| Investimento | Obras e bens (2.1.1.07.*, Móveis, Ferramentas, Equipamentos) |
| Neutro | Adiantamentos (2.1.1.05.*): fora do orçamento, como hoje |

- **Dia a dia se divide em recorrente e não recorrente** (decisão do usuário 2026-12-07: eventos, departamentos e doações são gastos não recorrentes). Cada área do dia a dia tem a marca `recorrente: boolean`, editável em Configurações. Padrão recorrente: Alimentação, Contas da casa, Limpeza e consumo, Taxas e tarifas, Preparo e plantio. Padrão não recorrente: Eventos e festividades, Departamentos, Doações e repasses próprios (2.1.1.02.0008/0009, área própria, separada de "Outras"), Manutenção, Outras. O Orçamento, o Hoje e os slides mostram os dois subtotais.
- Os códigos exatos são resolvidos pelo builder a partir de `DEFAULT_CHART`/`realValorTipos.json`. Conta sem área cai em "Outras" do seu lado (nunca some do total).
- O mapeamento é editável em Configurações (mover conta entre áreas, renomear área, criar área). Fica em `settings/areas`.
- **Correção do repasse**: os prefixos de repasse de despesa passam a ser os códigos dos fundos (2.1.1.02.0001–0007), não o grupo inteiro. Isso muda a receita/despesa própria e o status de saúde de meses passados. A mudança é intencional e precisa estar na nota de versão.
- Contribuição com destino: no orçamento, a receita ligada a uma área aparece ao lado dela ("Alimentação: gasto R$ 1.750, contribuições R$ 100, líquido R$ 1.650"). A contribuição para obra entra na capacidade de investimento.

### 2. Orçamento

- Documento `budgets/{ano}`: por área, valor mensal em centavos (inteiro) e, opcionalmente, valor por mês do ano para áreas sazonais (Festividades em dezembro, por exemplo). Inclui `imprevistosPct` (padrão 10% do dia a dia) e `metaObra?: { nome, cents }`. Guarda `updatedAt` e `updatedBy`.
- **Sugestão**: média dos últimos 12 meses fechados da área, com fator sazonal quando há ≥ 24 meses. É o mesmo `valueAt` do `baseline`. Botão "usar sugestão" por área e para todas.
- **Tela Orçamento**, de cima para baixo:
  1. Faixa-resumo: Entradas previstas (incluindo fundos) − Saídas do dia a dia (incluindo fundos) − Imprevistos = **Sobra para investimento /mês**. A área "Fundos e repasses" aparece nos dois lados, com entrada, saída e diferença.
  2. Lista de áreas do dia a dia: nome, média histórica, orçado (campo editável em R$), barra orçado × realizado no ano, variação vs. média.
  3. Receitas previstas por área, também editáveis (a sugestão de Mensalidades vem de previsto × adimplência de `duesBasis`, quando houver planilha).
  4. Tudo recalcula ao editar. Salvar é explícito ("Salvar orçamento 2027"), com versão anterior preservada para desfazer.
- Orçamento sem ano salvo: a tela mostra a sugestão e um aviso "ainda não aprovado".
- Orçamento é de um ano civil. Criar o ano seguinte copia o atual como ponto de partida.

### 3. Futuro e capacidade de investimento

- **Motor único**: `simulate()` passa a aceitar o orçamento como entrada. Cada conta recebe o valor da sua área repartido na proporção da base (mesma regra do ajuste "cents" atual). O Futuro, o Hoje e os slides usam a mesma saída.
- **Reserva mínima** = `reserveMonths` (3) × despesa fixa média, a regra atual.
- **Capital livre hoje** = saldo em contas − reserva mínima (pode ser negativo: "faltam R$ X para a reserva").
- **Tela Futuro**:
  1. Gráfico de linha de 12–24 meses: saldo projetado seguindo o orçamento, faixa da reserva mínima sombreada, área acima dela marcada como "livre para obra".
  2. Frase-resumo: "Seguindo o orçamento, em dez/27 o núcleo terá R$ X livre para obra."
  3. Com `metaObra`: "Obra 'Cozinha' (R$ 40 mil): disponível em mar/28". Sem meta: "Dá para investir até R$ X/mês."
  4. "E se?" leve: um controle temporário por área (−10%, −20%) que mostra quantos meses a data adianta, sem salvar. Substitui o Simulador.
- Contribuições para obra somam ao capital livre projetado.

### 4. Hoje e Histórico

- **Hoje** (substitui o Painel): saldo em contas com a reserva mínima marcada; resultado do mês; orçado × realizado do mês por área (barras horizontais, só as 5 maiores + "outras"); alertas curtos (área acima do orçado, reserva abaixo, mês prévio). Mantém o seletor de mês.
- **Histórico** (substitui Meses, Receitas, Despesas e Documentos como item de menu): barras mensais entrou × saiu com o saldo em linha, de 12/24/todos os meses; tabela por ano e área; clicar num mês abre o detalhe atual (balancete, receitas, despesas, documentos), que é mantido como subtela.
- **Meses fortes e fracos** (pedido do usuário 2026-12-07), no Histórico: para cada mês do ano (jan–dez), a média de entradas e de saídas comparada com a média anual, em barras acima/abaixo de zero ("dezembro: entrada +40% acima da média"). Filtro por área, para ver, por exemplo, quando Alimentação ou Manutenção sobem. Frase-resumo automática com os 2 meses que mais sobem e os 2 que mais descem, de cada lado. Reusa `domain/seasonality.ts` (`monthlyValues`, `byCalendarMonth`), que fica no projeto. A mesma informação alimenta a sugestão sazonal do Orçamento e entra nos slides (slide 3).
- **Menu**: Hoje, Histórico, Orçamento, Futuro, Sócios; abaixo, separado: Importar, Apresentações, Configurações.
- **Removidos**: páginas Projection, Simulator, Seasonality (o conteúdo útil da Sazonalidade vai para "Meses fortes e fracos"); itens de menu Meses/Receitas/Despesas/Documentos (as rotas `/meses/:month` etc. continuam como detalhe); `domain/projection.ts` e as Premissas manuais (`ForecastItem`), quando nada mais os usar. Os cenários salvos do Simulador são descartados; avisar o usuário antes de apagar dados existentes.

### 5. Sócios

- Uma lista: nome, mensalidade (em dia / N meses em atraso / sem planilha), regularidade 12 meses (%), **doou em 12 meses** (soma de itens de recibo nas contas Doações, Dízimos e Contribuições com destino 1.1.1.01.0002–0007, .0010), último pagamento.
- Filtros: todos / em atraso / doadores. Ordenação por coluna. Busca por nome.
- Topo: 3 números agregados (pagantes no mês, adimplência %, total doado 12 meses) e um gráfico pequeno de adimplência dos últimos 12 meses.
- Detalhe do sócio mantido, com doações por categoria acrescentadas.
- Removidas as abas Visão, Aging, Movimento, Previsão de mensalidades e Risco. A mesclagem de cadastros duplicados e o CSV de devedores auditado continuam.
- Privacidade: admin-only, como hoje; nada disso vai para snapshot.

### 6. Slides da reunião (v3)

Snapshot v3, imutável, só agregados, mesmas regras de supressão da v2. Um slide por pergunta, título em forma de frase com o veredito:

1. **Onde estamos**: "Temos R$ 38 mil; a reserva mínima é R$ 30 mil." Barra única com saldo, reserva marcada e livre para obra.
2. **De onde vem e para onde vai**: barras horizontais do mês (ou acumulado do ano): entradas por área à esquerda e saídas por área à direita, com "Fundos e repasses" dos dois lados.
3. **Como foi o ano**: 12 barras de sobra/falta por mês (verde/vermelho com sinal e rótulo, nunca só cor) e a linha do saldo, com destaque para os meses que costumam subir ou descer.
4. **Orçamento × realizado**: uma barra por área do dia a dia, orçado marcado; acima/abaixo em texto.
5. **Para onde vamos**: linha do saldo projetado com a reserva e o "livre para obra"; frase da data/valor.
6. **Pontos de atenção** (opcional, regra existente, editável).

- Drill-down por área mantido (clicar abre contas e despesas com fornecedor empresa, como na v2).
- Snapshots v1/v2 antigos continuam abrindo como estão.
- PDF A4 segue o mesmo conteúdo.
- Projetor com sala clara: contraste alto, fonte grande, rótulos diretos nos gráficos em vez de legenda.

## Restrições

- Centavos inteiros; competência ≠ data efetiva; caixa ≠ conta (o app já opera com um só caixa).
- Escrita só do admin; regras do Firestore deny-by-default para `budgets/*` e `settings/areas`.
- pt-BR, mobile-first para consulta, desktop para ajustar orçamento; WCAG AA; DESIGN.md; impeccable ≥ 36/40 por tela.
- Recharts (já instalado) para gráficos; nenhuma dependência nova.
- Cada parte é publicada antes da próxima (deploy com `-P prod`).

## Ordem de entrega

1. Áreas + correção dos repasses + Orçamento.
2. Futuro + capacidade de investimento (motor único).
3. Hoje + Histórico + menu enxuto + remoção de Projeção/Simulador/Sazonalidade.
4. Sócios.
5. Slides v3.

## Decisões minhas (para conferência do usuário)

- Reserva mínima = regra atual de 3 meses de despesa fixa.
- Imprevistos padrão = 10% do dia a dia, ajustável.
- Orçamento anual com valor mensal, sazonal opcional por área.
- Correção dos prefixos de repasse, que altera números passados de saúde.
- Cenários do Simulador e Premissas manuais são descartados.
- Doação por sócio = itens de recibo nas contas de doação, dízimo e contribuições com destino.

## Regras de cálculo (respostas à revisão)

- **Repasse retroativo**: saúde e "próprio" são calculados na leitura a partir dos balancetes guardados; o que está guardado é `settings/health`. A correção atualiza esse documento uma vez: se `passThroughDespesaPrefixes` ainda for o padrão antigo `['2.1.1.02']`, troca pelos códigos dos fundos. Se o usuário já tiver mudado o valor, não mexe. Atualiza também `DEFAULT_HEALTH`. Snapshots v1/v2 ficam congelados como estão.
- **Saldo de partida** = `totalAccountsCents` (todas as contas, como hoje). Contribuições para obra já recebidas estão dentro do saldo. As futuras entram na projeção como receita da área "Contribuições com destino → Obra". Não há soma extra, para não contar duas vezes.
- **Investimento fora da sobra**: o orçamento não orça a área Investimento. A projeção do Futuro assume zero gasto em obra e mostra o capital acumulando. `metaObra` é só uma linha-alvo no gráfico e uma frase com a data, sem consumir sobra. Gasto real em 2.1.1.07 aparece no Histórico e no Hoje como "investido".
- **Receitas na projeção**: vale o valor orçado de cada área de receita. A sugestão de Mensalidades usa `duesBasis` (previsto × adimplência) quando há planilha, senão a média de 12 meses. Valor digitado pelo usuário sempre vence a sugestão.
- **Orçado → contas no `simulate()`**: o valor da área é repartido entre as contas na proporção da base. Área sem base vai inteira para a primeira conta da área (ordem do código). Repasses seguem neutros.
- **Reserva mínima na projeção**: a despesa fixa média vem dos meses simulados, como `simulate` já faz hoje, portanto passa a seguir o orçamento. No Hoje, ela vem do histórico (12 meses fechados).
- **Imprevistos** entram como despesa própria na projeção: `imprevistosPct` × dia a dia orçado, todo mês.
- **Linhas antigas sem código resolvido** entram em "Outras" do seu lado, com aviso "N contas antigas sem correspondência" e link para Configurações. Nunca bloqueiam.
- **Desfazer**: um nível. `budgets/{ano}` guarda `previous` com a versão anterior. Anos passados podem ser editados.
- **Privacidade dos slides**: saldo e reserva já aparecem nos slides v1/v2 (Resumo, Saúde). São agregados do núcleo e foram aprovados antes. "Livre para obra" é derivado deles e não exige nova aprovação.

## Deixado ao builder

- Códigos exatos de cada área a partir do plano de contas; nome e ícone das áreas.
- Layout fino das telas e dos slides, dentro do DESIGN.md.
- Estrutura interna dos módulos de domínio (ex.: `domain/budget.ts`).
- Nome dos campos no Firestore.
