# Orçamento e aprovações — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Orçamento anual, obrigações, reservas e aprovação humana. **Architecture:** módulos distintos integrados ao ledger. **Tech Stack:** herdar stack. **Spec:** specs 04 e 05.

## Global Constraints
Orçamento anual/mensal; reserva/compromisso não é lançamento; sem dupla dedução; IA não aprova.

## Review Focus
Versão aprovada; liquidação parcial; compromisso liquidado; alteração pós-aprovação; recorrência repetida.

---
### Task 1 — Orçamento
- [ ] Testar distribuição mensal/versões; implementar por caixa/categoria; comparar orçado×realizado.
### Task 2 — Pagar/receber
- [ ] Testar liquidação parcial/idempotência; implementar obrigações/recorrências; verificar projeção sem duplicidade.
### Task 3 — Aprovações
- [ ] Testar alçadas/segregação/invalidação; implementar workflow auditável; validar autorização backend.
### Task 4 — Reservas/cenários
- [ ] Testar disponibilidade sem dupla dedução; implementar reservas/cenários; validar premissas.
