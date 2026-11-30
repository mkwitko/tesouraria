# Claude Code — Central da Tesouraria

Leia `docs/README.md` antes de qualquer tarefa. Inspecione o repositório, stack, testes, scripts e infraestrutura antes de propor alterações. Use Superpowers: brainstorming → spec/design → writing-plans → TDD → revisão → verificação. Trabalhe em fatias pequenas.

## Invariantes
- Caixa = destinação gerencial; conta = custódia. Não confundir nem somar saldos.
- Transferência interna é neutra no consolidado; Feirinha→Núcleo exige aprovação.
- Lançamento confirmado é imutável; corrigir por estorno vinculado.
- Orçamento, previsão, compromisso, reserva, pagamento e conciliação são distintos.
- Não deduzir obrigação duas vezes; saldo negativo vedado por padrão.
- Dinheiro em centavos inteiros, nunca float; competência e data efetiva separadas.
- Importação e recorrência idempotentes; operações compostas transacionais.
- Real Valor é fonte contábil oficial; não presumir API nem substituí-lo.
- IA sugere OCR/classificação/resumo com revisão humana; nunca aprova, paga ou transfere.

## Privacidade
Sem portal individual de membros. Contribuições individuais restritas e exportações auditadas. Apresentações usam agregados sem nomes, iniciais, fotos, IDs, valores individuais, rankings ou listas de inadimplência. Suprimir grupos pequenos e filtros reidentificáveis. Logs sem segredos, documentos, dados bancários integrais ou PII desnecessária.

## Engenharia
Preferência inicial React/TypeScript, Node/Fastify, PostgreSQL, condicionada à inspeção. RBAC deny-by-default; validação na fronteira; testes unitários, integração, contrato e E2E. Sem dependência paga sem justificar custo. Mobile-first, acessível, pt-BR. Definition of Done: critérios cobertos, lint/typecheck/build/testes passando, segurança/auditoria revisadas, docs atualizados e evidências no relatório.

Não executar pagamentos, transferências bancárias, mensagens em massa, operações em produção ou exclusões irreversíveis. Perguntar se faltar decisão que altere regras financeiras, privacidade ou permissões.

## Rumo atual
O MVP é um painel somente leitura sobre exportações do Real Valor (ADR-007: `docs/architecture/adr/007-painel-somente-leitura-firebase.md`; design: `docs/superpowers/specs/2026-11-30-painel-tesouraria-design.md`). Os invariantes acima valem, exceto os de workflows de aprovação, transferência interna/Feirinha→Núcleo e ledger próprio com estorno, que não se aplicam ao MVP (o sistema não movimenta nem escritura).
