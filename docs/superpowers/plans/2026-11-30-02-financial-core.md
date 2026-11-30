# Caixas, contas e ledger — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Saldos por caixa/conta e lançamentos íntegros. **Architecture:** módulos cashboxes/accounts/ledger com transações atômicas. **Tech Stack:** herdar após inspeção. **Spec:** specs 02 e 03; ADRs 002/003.

## Global Constraints
Centavos inteiros; competência/data efetiva; append-only; transferência neutra; idempotência e concorrência.

## Review Focus
Precisão inválida; rota proibida; retry concorrente; disputa por saldo; estorno.

---
### Task 1 — Caixas e contas
- [ ] Testar conta com múltiplas caixas; implementar alocações/matriz de rotas; validar Feirinha→Núcleo sob aprovação.
### Task 2 — Ledger
- [ ] Testar entradas/saídas em centavos; implementar rascunho/confirmação atômica; verificar concorrência.
### Task 3 — Estornos
- [ ] Testar vínculo/imutabilidade; implementar estorno e novo lançamento corretivo; verificar saldo/histórico.
### Task 4 — Classificação
- [ ] Testar categorias/centros sem duplicação; implementar cadastro preservando histórico.
