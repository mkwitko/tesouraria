# SPEC 01 — Fundação e acesso

FND-001: organização única no MVP, organization_id no domínio. FND-002: autenticação e sessão revogável. FND-003: RBAC por ação/escopo, negar por padrão. FND-004: papéis admin, tesoureiro, aprovador, operador, auditor/leitor, apresentador. FND-005: mudanças de permissão auditadas. FND-006: impedir autoaprovação quando política exige. FND-007: BRL, America/Sao_Paulo, exercício/calendário configuráveis. FND-008: auditoria de operações sensíveis.

Aceite: sem acesso cross-organization/IDOR; sessão revogada não opera; mudança de papel gera evento; usuário sem permissão recebe 403 sem revelar registro.
