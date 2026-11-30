# ADR-006 — Monólito modular

Status: Proposto. Contexto: escopo multi-domínio e operação inicial pequena. Opções: monólito modular, microserviços, serverless distribuído. Decisão proposta: monólito modular com fronteiras explícitas, PostgreSQL e jobs assíncronos somente quando necessários. Consequência: menor custo e complexidade; extrair serviços apenas com evidência de escala/isolamento.
