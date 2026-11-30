# SPEC 03 — Ledger e lançamentos

Tipos: receita, despesa, transferência, ajuste inicial controlado, estorno. LED-001 BRL em centavos inteiros; rejeitar precisão inválida/NaN/infinito. LED-002 competência e data efetiva distintas. LED-003 rascunho editável; confirmado append-only. LED-004 corrigir por estorno vinculado e novo lançamento. LED-005 caixa, conta, categoria, centro opcional, descrição, evidência, autor e origem. LED-006 operações atômicas. LED-007 idempotency key. LED-008 proteger concorrência de saldo. LED-009 transferência origem/destino mesmo valor. LED-010 excluir transferência interna de receitas/despesas consolidadas. LED-011 auditar motivo/referência do estorno.

Aceite: retry não duplica; estorno mantém original; despesas concorrentes não consomem saldo duas vezes.
