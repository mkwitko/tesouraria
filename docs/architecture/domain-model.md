# Modelo de domínio

Domínios: Organization/User/Role/Permission/AuditEvent; Cashbox/FinancialAccount/CashAllocation/TransferPolicy; LedgerTransaction/Entry/Reversal; Category/CostCenter; Budget/BudgetLine/ForecastScenario; Payable/Receivable/Recurrence/Commitment/Reserve; Approval/DecisionMinute; Member/Contribution; EventProject/EventSettlement/PurchaseRequest/Quote; Supplier/PriceObservation; Asset/Maintenance/DonationInKind; BankStatement/StatementLine/ImportBatch/Reconciliation; Document/OCRSuggestion; MonthlyClose/Snapshot; Report/PresentationSnapshot/Notification.

Invariantes: cada lançamento tem organização, valor em centavos, competência, data efetiva, origem e autor; transferência tem origem/destino e não compõe receita/despesa; conta pode custodiar várias caixas via alocações rastreáveis; reserva/compromisso não são lançamentos; confirmado é append-only; importação idempotente; snapshot imutável; reabertura cria versão; contribuições segregadas.

BRL inicial, integer cents. Saldo de conta e saldo por caixa não se somam. Disponibilidade desconta cada obrigação uma vez. Doação em espécie não altera fluxo de caixa.

Arquitetura proposta sujeita a inspeção: monólito modular, React/TS, Node/TS/Fastify, Zod, PostgreSQL, worker somente quando necessário, storage privado, testes unitários/integração/contrato/E2E. Evitar microserviços/Kafka/Kubernetes/IA obrigatória sem evidência.
