# ADR-007: Painel somente leitura sobre o Real Valor (Firebase)

Status: Aceito (2026-11-30)

## Contexto
O tesoureiro precisa entender a situação financeira, ver o histórico desde 2024, acompanhar contribuições por sócio e projetar o caminho até um estado saudável. Todo mês ele exporta relatórios do Real Valor (Balancete PDF, Receitas e Despesas XLSX, OFX, anexos). O plano original (SPECs 01–12) previa ledger próprio, aprovações e transferências, escopo grande demais para o primeiro ciclo.

## Opções
- A. Seguir os planos 01–05: sistema financeiro completo (ledger, aprovações, reservas, conciliação).
- B. Painel somente leitura que importa as exportações do Real Valor, com caixas gerenciais, saúde financeira, projeções e apresentação agregada.
- C. Planilhas manuais sem sistema.

## Decisão
Opção B. O sistema não aprova, não transfere, não movimenta dinheiro e não substitui a escrituração; correções são feitas no Real Valor e reimportadas. Stack: React/TypeScript (Vite), Firebase Auth + Firestore, allow-list de administradores (`email_verified` obrigatório), arquivos em Cloudflare R2 via Worker. Todo o sistema é restrito a administradores; a apresentação é gerada por botão, congelada em snapshot e usa só agregados.

## Consequências
- Saem do MVP: workflows de aprovação, alçadas, matriz de rotas de transferência, reservas, ledger próprio com estorno, fechamento com checklist, OCR/IA. Planos 01–05 ficam suspensos.
- Continuam valendo: Real Valor como fonte oficial; centavos inteiros; competência separada de data efetiva; importação idempotente; caixa distinto de conta (nunca somar); apresentação sem nomes, ranking ou inadimplentes; logs sem PII; IA não aprova nem paga.
- Histórico individual de sócios existe nas telas internas (admins); retomar aprovações/ledger exige novo ADR.
- ADR-006 (monólito modular) deixa de orientar o primeiro ciclo.

Design: `docs/superpowers/specs/2026-11-30-painel-tesouraria-design.md`.
