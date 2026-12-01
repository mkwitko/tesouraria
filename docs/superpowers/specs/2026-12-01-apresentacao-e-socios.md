# Apresentação mensal v2 e análise de sócios

Status: aprovado pelo usuário em 2026-12-01 (itens 1–4, 7, 8 na apresentação; 5 e 6 só no sistema, "e mais").
Referência: demonstrativo antigo da tesouraria (PDF Canva, out/2026): tabela completa de entradas e saídas com observações por linha, resumo mês anterior × atual com caixa/banco, nº de sócios, inadimplência total.

## Parte A — Apresentação (snapshot imutável, só agregados)
1. **Drill-down por categoria do plano de contas** (decisão do usuário 2026-12-01: só por categoria; o slide por caixa sai da apresentação por enquanto — caixas continuam no sistema). Clicar abre: categorias/subcategorias, evolução 12 meses, e para despesas a lista de lançamentos com fornecedor (empresa), data e valor. Receitas só agregadas, nunca nome de sócio. Navegação por teclado e voltar.
2. **Repasses à parte**: bloco "Repasses (entra e sai)" com os pares 1.1.1.02/2.1.1.02 lado a lado e saldo líquido; receita e despesa próprias sem repasses.
3. **Observações por linha**: antes de gerar, o tesoureiro pode anotar linhas (ex. "Cesta básica DEBEN"); as notas ficam congeladas no snapshot. Aviso de não escrever nomes de pessoas.
4. **Comparações**: mês × mês anterior × mesmo mês do ano anterior (quando existir) e tendência 12 meses.
7. **Pontos de atenção**: slide final gerado por regras (reserva abaixo da meta, despesa > 2× média da categoria, queda de pagantes > 10%, mês prévio, repasse com saldo ≠ 0), editável antes de gerar.
8. **PDF A4**: exportar a apresentação para ata (print CSS, uma seção por página), mantendo a regra de privacidade.
Fora da apresentação: dados de sócios além de contagens agregadas já existentes.

## Parte B — Sistema: análise de sócios (admin)
Fontes: recibos (por sócio), Mensalidades (previsto/pago/aberto por sócio e mês), aliases.
- **Visão geral**: sócios ativos, pagantes no mês, adimplência % (pago/previsto), inadimplência R$, ticket médio por sócio, evolução 24 meses.
- **Aging**: devedores por faixa (1, 2–3, 4–6, 7+ meses) com lista nominal (admin), valor e último pagamento; exportável em CSV auditado no próprio app (registro de quem/quando).
- **Movimento**: novos sócios (primeiro recibo), sócios que pararam de pagar (sem recibo há 3+ meses), reativados.
- **Projeção de mensalidades**: próximos 12 meses = previsto × taxa de adimplência (média móvel 6 meses) com cenários (adimplência atual, +5 pp, meta definida pelo usuário) e efeito na reserva/saúde (integra com a Projeção existente, sem alterar fórmulas: entra como cenário adicional).
- **Risco**: sócios com 2+ meses em aberto e tendência de queda; ordenável; sem envio de mensagens (proibido em massa).
- **Detalhe do sócio**: adiciona linha do tempo previsto × pago, regularidade (% meses pagos), média de contribuição por categoria.
Privacidade: tudo isso é admin-only; nada entra em snapshot além do que a Parte A permite.

## Restrições
Centavos inteiros; sem alterar regras financeiras existentes; pt-BR; DESIGN.md; impeccable ≥ 36/40 por tela; revisão de código antes de publicar.

## Parte C — Simulador de cenários e sazonalidade (sistema, admin)
Pedido do usuário (2026-12-01): "se mantivermos a receita e os gastos como estão hoje, como estaremos em 1 ano; se diminuirmos 10% o custo em alimentação, como estaremos; com o histórico, quais meses se gasta mais, variação de receita em períodos do ano".
- **Base "como está hoje"**: cada categoria do plano de contas projetada pelo seu histórico (média dos últimos 12 meses; com ≥ 24 meses, fator sazonal por mês do ano), repasses neutros, saldo inicial = saldo em contas do último mês fechado.
- **Ajustes por categoria**: o usuário cria um cenário com ajustes em % ou R$/mês por categoria de receita ou despesa (ex. Alimentação −10%), com mês de início e fim opcionais, e itens pontuais (entrada/saída única). Vários cenários nomeados, salvos (`scenarios/{id}`), comparáveis lado a lado com a base.
- **Resultado** (12 meses, horizonte ajustável 6–36): saldo mês a mês, receita e despesa própria, superávit, meses de reserva e status de saúde por mês (fórmulas existentes de saúde), mês em que a meta é atingida ou perdida, diferença vs base em R$ e meses de reserva.
- **Sazonalidade** (histórico): mapa de calor mês × ano por total e por categoria (receita e despesa), ranking dos meses que mais gastam/arrecadam, média por mês do ano com faixa min–máx, variação ano contra ano, categorias com maior variação.
- Integra a Projeção existente (os 3 cenários atuais continuam) e o cenário de mensalidades da Parte B; não altera as fórmulas de saúde nem os snapshots.
Ordem: B → C → A.

## Decisões de privacidade da apresentação (2026-12-01)
- Supressão por < 5 contribuintes distintos (por mês do pacote, aliases resolvidos) vale para 1.1.1.01 (contribuições) e fundos de repasse 1.1.1.02; 1.1.1.03 (vendas: Bazar, Cantina, Promoções, Encontros) aparece normalmente. Linhas agrupadas por grupo pai, com dobra da menor conta visível para impedir subtração.
- Repasse só aparece sozinho com os dois lados zerados, ou ≥ 5 pagantes no mês e saída ≤ entrada.
- Fornecedor só por nome se parecer empresa (sufixo LTDA/ME/MEI/EPP/EIRELI/S.A., CNPJ, palavra de comércio) ou estiver na lista de fornecedores públicos; pessoa física vira total por conta.
- Risco residual aceito: repasse de valores de meses anteriores pode ser deduzido dos totais oficiais do balancete (que não podem ser ocultados); ligar a uma pessoa exige saber que o fundo teve 1–4 pagantes no mês anterior.
- Mês inteiro com < 5 contribuintes: receita própria/superávit fora das comparações; mês atual ainda mostra superávit (aceito, improvável com ~90 sócios).
