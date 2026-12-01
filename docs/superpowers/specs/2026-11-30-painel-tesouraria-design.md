# Painel da Tesouraria — Design (MVP)

Data: 2026-11-30. Status: aprovado (2026-11-30). Substitui o rumo operacional das SPECs 01–12 para o primeiro ciclo (ver "Mudança de rumo").

## Intenção

O tesoureiro do Núcleo Mestre José Carvalho quer entender a situação financeira real, ver o histórico desde 2024, acompanhar o comportamento de cada sócio e projetar o caminho até um estado financeiro saudável. Todo mês ele exporta os relatórios do Real Valor e sobe no sistema. Um botão gera uma apresentação interativa (balancete, caixas, evolução, saúde e projeções) para mostrar à diretoria.

## Mudança de rumo (registrar como ADR-007)

- O sistema é **somente leitura sobre o Real Valor**: não aprova, não transfere, não movimenta dinheiro, não substitui a escrituração. Correções são feitas no Real Valor e reimportadas.
- Saem do MVP: workflow de aprovações, alçadas, matriz de rotas de transferência, reservas, ledger próprio com estorno, fechamento com checklist, OCR/IA.
- Continuam valendo: Real Valor é fonte oficial; dinheiro em centavos inteiros; competência ≠ data efetiva; importação idempotente; caixa ≠ conta (nunca somar saldo de caixa com saldo de conta); apresentações só com agregados, sem nomes, sem ranking, sem lista de inadimplência; logs sem PII; IA não aprova nem paga.
- Todo o sistema é restrito a administradores (allow-list). Por isso o histórico individual de sócios fica disponível em todas as telas internas; só a apresentação é agregada.

## Objetivos

1. Importar um mês (Balancete PDF + Receitas XLSX + Despesas XLSX + OFX opcional + demais PDFs como anexo) com prévia e confirmação.
2. Carga histórica de jan/2024 a out/2026 em lote, e depois um mês por vez.
3. Painel com saldos por conta (Sicredi, Transitória, Carteira) e totais por caixa, sem somar um com o outro.
4. Caixas configuráveis: criar caixas e definir regras que levam cada receita/despesa a uma caixa; ajuste manual por movimentação.
5. Histórico por sócio: quanto, quando, o quê, frequência, meses sem contribuição.
6. Saúde financeira: superávit mensal **e** reserva de 3 meses de despesas fixas.
7. Projeção de 12 meses com cenários conservador/base/otimista e premissas manuais.
8. Apresentação interativa gerada por botão, congelada em snapshot.

Não-objetivos: escrituração, pagamentos, integração automática com banco/Real Valor, portal de sócio, mensagens a sócios, app nativo, multi-organização.

Anti-objetivos: apresentação que exponha qualquer pessoa; números que não batam com o balancete oficial sem aviso; dado bancário/documento acessível sem login admin.

## Fontes de dados (verificadas em out/2026)

| Arquivo | Uso | Chave idempotente |
|---|---|---|
| A1 Balancete (PDF) | Agregados oficiais do mês: saldo anterior, receitas/despesas por plano de contas (código hierárquico `1.1.1.01.0001`), resultado, saldo final por conta | mês `YYYY-MM` |
| Receitas (XLSX, aba `Receitas`) | Recibos: data, número, pagador; itens por beneficiário com descrição `Categoria - complemento` e valor | número do recibo (`0856-2026`) |
| Despesas (XLSX, aba `Despesas`) | Despesas: número, data, categoria, tipo/nº doc, fornecedor, valor, observações | número da despesa (`D0219-2026`) |
| A2 Extrato (OFX) | Movimentos bancários: data, valor, FITID, memo; saldo | FITID |
| A3 Controle de Caixa, C1, C4, A2 PDF, A5 PDF | Anexos para consulta | SHA-256 do arquivo |

Formato do XLSX de Receitas: linha de cabeçalho do recibo tem data, número, pagador, `Total`, valor; linhas seguintes têm nome de beneficiário (opcional) ou item (descrição + valor); linha vazia separa recibos. Um recibo pode cobrir mais de um beneficiário.

Observação importante: "Mensalidade" no recibo é repartida pelo Real Valor entre Custo Operacional e fundos no balancete. Por isso a classificação contábil oficial vem do balancete; o detalhe por sócio vem do XLSX. Validação na importação: soma dos recibos = total de receitas do balancete; soma das despesas = total de despesas do balancete. Divergência gera aviso, não bloqueio.

### Real Valor antigo (jan/2024 a meados de 2026)

Meses anteriores à troca do Real Valor só existem em PDF do sistema antigo, lidos no navegador (pdf.js) e detectados pelo conteúdo: Balancete de verificação (saldo anterior caixa/banco, entradas e saídas por nome de conta, saldo caixa e banco), Relatório de Entradas (recibos `Nº: 0001/2024` → `0001-2024`; cancelados e reservados ignorados), Relatório de Saídas (agrupado por tipo; sem número, id `L<AAAA-MM>-<ordem>`) e Entrada por forma de pagamento (só receitas; preenche o espaço Forma de pagamento). Cada leitor confere seus totais e bloqueia divergência.

O balancete antigo não tem códigos. `accountMap/{tipo}-{nome normalizado}` = `{ name, kind, code }` dá o código atual; o padrão é o nome idêntico (após normalização, do mesmo tipo) no plano de contas atual (`DEFAULT_CHART` em `src/domain/accounts.ts`, mais os códigos dos meses gravados). Nome sem correspondência exata fica pendente (nunca por semelhança) e bloqueia o mês até ser escolhido em Configurações → Contas do Real Valor antigo. Com tudo mapeado, o balancete vira linhas analíticas e sintéticas de nível 4, e as regras de saúde valem sem mudança. O id inclui o tipo porque o mesmo nome existe em entradas e saídas.

## Abordagens consideradas

- **A (escolhida): leitura no navegador.** XLSX via SheetJS, balancete PDF via pdf.js, OFX por parser simples. Sem servidor de aplicação. Risco: mudança de layout do PDF do balancete exige ajuste do parser.
- B: só PDFs. Descartada: XLSX do Real Valor existe e é mais confiável.
- C: script local para histórico + app para meses novos. Descartada: duplica parsers.

## Arquitetura

- **Frontend:** React + TypeScript + Vite, React Router, Recharts, Tailwind. pt-BR, mobile-first, acessível.
- **Firebase (plano Spark):** Hosting; Auth com e-mail e senha (sem cadastro pela interface; conta admin criada pelo agente antes do deploy e com e-mail verificado); Firestore (região `southamerica-east1`). Regras do Firestore negam tudo exceto e-mails verificados na allow-list (inicial: `tes.mestrejosecarvalho@udv.org.br`).
- **Cloudflare:** bucket R2 privado para os arquivos originais + um Worker pequeno que valida o ID token do Firebase (JWKs do Google, `aud` = project id, e-mail na allow-list) e devolve URL assinada de upload/download com validade curta. Chaves do R2 só no Worker.
- Sem Cloud Functions, sem servidor próprio.

## Modelo de dados (Firestore)

- `months/{YYYY-MM}`: saldoAnterior, receitas[] e despesas[] do balancete (código, nome, nível, centavos), resultado, saldosFinais por conta, totais conferidos (XLSX vs balancete), importadoEm, hashes das fontes.
- `receipts/{numero}`: data, mês, pagador, itens[{beneficiario, descricao, categoria, complemento, centavos, caixaId, caixaManual?}].
- `expenses/{numero}`: data, mês, categoria, tipoDoc, numDoc, fornecedor, centavos, observacoes, caixaId, caixaManual?.
- `bankTx/{fitid}`: conta, data, centavos, tipo, memo, mês.
- `members/{slug}`: nome canônico, apelidos (variações de grafia), ativo. Derivado de pagadores e beneficiários; mesclagem manual de duplicados.
- `cashboxes/{id}`: nome, cor, ativa, padrão (exatamente uma; inicial Núcleo).
- `cashboxRules/{id}`: tipo (receita|despesa), categoria, complemento contém (opcional), caixaId, prioridade.
- `documents/{sha256}`: mês, tipo (A1..C4), nome, chave R2, tamanho.
- `forecastItems/{id}`: premissas manuais (descrição, tipo, centavos, mês ou recorrência, caixa, cenário).
- `settings/health`: mesesReserva = 3; categorias de despesa fixa; categorias/grupos de repasse.
- `snapshots/{id}`: dados agregados congelados da apresentação, criadoEm, mês de referência.

Dinheiro sempre inteiro em centavos. Reimportação sobrescreve pelo ID (Real Valor é a verdade), preserva `caixaManual` e registra quem/quando importou.

## Regras de caixa

Caixas iniciais: Núcleo (padrão), Jovens, Brechó, Feirinha. Regras iniciais:
- receita, categoria `Bazar` → Brechó
- receita, categoria `Outras Receitas de Associados`, complemento contém `feirinha` → Feirinha
- receita, categoria `Cantina Jovens` → Jovens
- sem regra → caixa padrão

Comparação sem acento e sem caixa alta. Ao alterar regras, reaplicar a todos os itens sem `caixaManual`. Tela "Caixas": criar/editar/desativar caixa, editar regras, ver prévia de quantos itens cada regra pega.

Limitação conhecida: o saldo por caixa é a soma de receitas menos despesas atribuídas desde o início do histórico; não existe saldo inicial por caixa nos documentos. Proposta: campo opcional "saldo inicial em jan/2024" por caixa.

## Saúde financeira

- **Receita própria** = receitas do balancete menos grupos de repasse (padrão `1.1.1.02 Receitas de Contribuições`). **Despesa própria** = despesas menos repasses (padrão `2.1.1.02`) e menos adiantamentos (`2.1.1.05`). Grupos configuráveis.
- **Superávit mensal:** receita própria − despesa própria > 0.
- **Reserva:** saldo total em contas (soma das contas, nunca das caixas) ÷ média de 12 meses das despesas fixas ≥ 3 meses.
- Status do mês: saudável (ambos), atenção (um), crítico (nenhum).

## Projeção

Determinística e reproduzível. Base por categoria do balancete = média dos últimos 12 meses ajustada pelo fator sazonal do mesmo mês no ano anterior (quando houver 2 anos). Cenários: conservador (receitas −10%, despesas +10%), base, otimista (receitas +10%, despesas −5%), percentuais editáveis. Somam-se as premissas manuais. Saída: saldo projetado mês a mês, mês em que atinge a meta de reserva, superávit necessário para atingir a meta em N meses. Toda projeção mostra data, premissas e versão.

## Telas

Painel · Importar · Meses (balancete por mês, comparativos) · Receitas · Despesas/Fornecedores · Sócios (lista + ficha individual com gráfico e meses sem contribuição) · Caixas (config) · Projeção · Documentos · Apresentações.

## Apresentação

Botão "Gerar apresentação" escolhe o mês e grava um snapshot agregado. Tela cheia, navegação por teclado/toque, slides: resumo do mês; receitas × despesas; por caixa; principais categorias; evolução (12–36 meses); saúde (superávit + reserva); projeção por cenário; próximos passos (texto livre). Sem nomes de sócios, sem valores individuais; fornecedores pessoa física não aparecem (só categorias). Snapshot publicado não muda.

## Segurança e privacidade

- Regras do Firestore deny-by-default: exigem `email_verified` e e-mail na allow-list; teste das regras no emulador.
- Conta admin é criada antes de publicar o app, para ninguém registrar o e-mail antes.
- Worker R2 valida token e allow-list; URLs assinadas ≤ 5 min; bucket sem acesso público.
- Dados pessoais e religiosos de sócios são sensíveis (LGPD art. 11): só admins, sem logs com nomes/valores, sem dados reais em testes ou fixtures.
- Segredos fora do repositório (`.env` ignorado; segredos do Worker via `wrangler secret`).

## Testes

TDD com Vitest para parsers (fixtures sintéticas no formato real), regras de caixa, saúde, projeção e dinheiro. Regras do Firestore com emulador. Um E2E de fumaça (Playwright) no emulador: login, importar mês sintético, ver painel, gerar apresentação.

## Decisões complementares (chamadas do designer, revisáveis)

- **Amostras reais:** arquivos reais de out/2026 existem localmente e têm camada de texto (pdftotext funciona). Parsers são validados contra eles localmente, fora do repositório; o repositório só guarda fixtures sintéticas no mesmo formato. Ao importar o primeiro mês de 2024, conferir se o layout mudou.
- **Carga histórica:** mesma tela de importação, em lote: o usuário solta vários arquivos de vários meses, o app agrupa por mês (pelo conteúdo), mostra prévia por mês e importa em sequência com progresso. Como a importação é idempotente, retomar = reenviar.
- **Cota do Firestore:** `months/{YYYY-MM}` guarda também agregados derivados (total por caixa, por categoria, nº de recibos, totais por sócio no mês). Painel, projeção e apresentação leem só `months` (~36 docs). Recibos/despesas individuais são lidos só nas telas de detalhe.
- **Atribuição de caixa:** receitas pelos itens do XLSX de Receitas; despesas pelo XLSX de Despesas. Totais por caixa batem com o total do XLSX, que bate com o total do balancete (verificado em out/2026: 16.933,68 e 15.018,53). A conferência compara só totais, não código a código.
- **Despesa fixa (padrão):** grupos `2.1.1.03` (administrativas) e `2.1.1.04` (financeiras), exceto Festividades e Alimentação; editável em Configurações.
- **Plano de contas:** códigos padrão configuráveis; se mudarem ao longo de 2024–2026, o usuário ajusta o mapeamento.
- **Sócios duplicados:** junção automática por nome normalizado (sem acento, minúsculas, espaços únicos) + mesclagem manual.
- **Apresentação:** não contém dado de sócio. Contagens derivadas de pessoas (ex.: nº de contribuintes) só aparecem se ≥ 5. Totais por caixa e categoria não são dados pessoais e aparecem normalmente.
- **Deploy:** o agente cria o projeto Firebase e o Worker com as credenciais já logadas do usuário, após confirmação.

## Fica para o construtor

Estrutura de pastas, componentes de UI, paleta e tipografia, estratégia de cache de leitura, detalhes de navegação da apresentação.

## Pendências do usuário

- Conta Cloudflare para o R2 e o Worker.
- Saldos iniciais por caixa em jan/2024, se existirem.
