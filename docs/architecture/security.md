# Segurança e privacidade

RBAC por ação/escopo, deny-by-default; papéis propostos admin, tesoureiro, aprovador, operador, auditor/leitor, apresentador. Segregação: solicitante não aprova a própria operação quando houver segundo aprovador. MFA para aprovadores quando suportado; sessões revogáveis.

Contribuições, dados bancários e documentos restritos. Apresentação recebe dataset agregado sem drill-down; suprimir grupos pequenos e filtros reidentificáveis. Exportações sensíveis auditadas. Criptografia em trânsito/repouso, storage privado, URLs temporárias. Logs sem PII desnecessária.

Auditoria registra ator, ação, entidade, instante, motivo, correlação e mudanças relevantes. OCR guarda confiança e origem; revisão humana obrigatória. Testar IDOR/BOLA, privilege escalation, CSRF/XSS, SQLi, upload malicioso, enumeração, exportação indevida, replay, race condition, adulteração de snapshot e vazamento em logs.
