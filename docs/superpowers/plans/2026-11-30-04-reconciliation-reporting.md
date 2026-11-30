# Conciliação, fechamento e relatórios — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Importar extratos, conciliar, fechar períodos e publicar relatórios agregados. **Architecture:** importação idempotente, revisão humana e snapshots. **Tech Stack:** herdar; CSV/OFX antes de APIs. **Spec:** specs 09 e 10.

## Global Constraints
Idempotência; conciliação manual; snapshot imutável; sem dados individuais.

## Review Focus
Arquivo repetido/inválido; match agrupado; diferença não explicada; reabertura; inferência por filtro.

---
### Task 1 — Importação
- [ ] Testar hash/dedup/encoding/linhas inválidas; implementar prévia/confirmar; verificar reimportação.
### Task 2 — Conciliação
- [ ] Testar match individual/agrupado; implementar sugestão/confirmação; verificar trilha.
### Task 3 — Fechamento
- [ ] Testar checklist/exceção/reabertura; implementar snapshot versionado; verificar reprodução.
### Task 4 — Relatórios
- [ ] Testar agregados/supressão; implementar dashboard/apresentação; verificar ausência de drill-down individual.
