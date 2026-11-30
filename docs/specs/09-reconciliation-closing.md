# SPEC 09 — Extratos, conciliação e fechamento

Importação CSV/OFX inicialmente; validar arquivo, conta, período, encoding, cabeçalho e totais; ImportBatch/hash; deduplicar por ID bancário ou chave composta; prévia antes de confirmar; reimportação idempotente. API bancária/Real Valor só após validação de viabilidade, custo e autorização.

Conciliação: sugestão por valor/data/descrição; nunca confirmar automaticamente; suportar agrupamento/divisão com justificativa; pendências visíveis e auditadas.

Fechamento: checklist por período/caixa; conferir saldos, extratos, caixa físico, alocações, contribuições, obrigações, adiantamentos, eventos e documentos; explicar variações; bloquear pendências críticas ou permitir exceção aprovada; snapshot imutável; reabertura justificada/versionada; exportação autorizada.

Aceite: arquivo repetido não duplica; pendência não some; snapshot reproduzível.
