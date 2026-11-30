# Runbook — Painel da Tesouraria

Operação do painel (SPA React no Firebase Hosting + Firestore + Worker Cloudflare/R2). Os comandos de publicação são executados pelo operador, nunca por automação.

## Importar um mês

1. Reúna os arquivos do mês: Balancete (PDF), Receitas e Despesas (XLSX do Real Valor), extrato (OFX, opcional) e anexos.
2. Entre no painel com conta admin verificada e abra **Importar**.
3. Solte os arquivos (ou "Escolher arquivos"). O painel detecta o tipo e agrupa por mês.
4. Confira a tabela: os totais de Receitas e Despesas da planilha devem bater com o balancete (✓). Meses com erro de leitura ou incompletos ficam bloqueados; corrija ou remova o arquivo.
5. Marque os meses e clique em **Importar N meses**. A importação é idempotente: reimportar o mesmo mês não duplica registros e preserva o caixa manual.
6. Os arquivos originais vão ao R2 (se `VITE_FILES_URL` estiver configurada); o resultado de cada mês aparece na coluna Problemas.

### Carga histórica

Solte todos os meses de uma vez (vários balancetes, planilhas e anexos). O painel cria um pacote por mês e importa os selecionados em ordem. Anexos sem mês detectável caem em "Sem mês": escolha o mês no seletor. Antes de uma carga grande, valide os arquivos localmente com `pnpm tsx scripts/check-real.ts <pasta>` (imprime só contagens e totais).

## Adicionar um admin

A allow-list existe em dois lugares e os dois devem ser alterados:

1. `firestore.rules`: adicionar o e-mail na lista em `isAdmin()`.
2. `worker/wrangler.toml`: adicionar o e-mail em `ALLOWED_EMAILS` (separado por vírgula).
3. Criar a conta (Firebase Console > Authentication) e enviar a verificação de e-mail; o acesso exige `email_verified`.
4. Publicar (comandos abaixo): regras e Worker.

## Backup e recuperação

Decisão do usuário: **não há backup do Firestore**.

- Recuperável: tudo que vem dos arquivos originais. Eles ficam no R2; basta reimportar os meses.
- **Não recuperável**: ajustes manuais feitos no painel — caixa manual, regras de classificação, mesclas de sócios, premissas (projeção/saúde) e apresentações geradas.
- Se uma coleção for apagada ou corrompida, reimporte os meses e refaça os ajustes manuais à mão.

## O layout do Real Valor mudou

Sintomas: importação recusa o arquivo ("campos obrigatórios ausentes", "soma difere do total") ou valores zerados.

1. Rode `pnpm tsx scripts/check-real.ts <pasta com os arquivos do mês>` e veja qual parser falha.
2. Ajuste o parser correspondente em `src/import/` (`balancete.ts`, `xlsx.ts`, `ofx.ts`) com um teste que reproduza o novo layout usando dados fictícios.
3. Rode `pnpm test` e `pnpm test:e2e`, publique e reimporte o mês afetado.

## Publicação (operador)

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm test:worker && pnpm build && pnpm test:e2e
firebase deploy --project prod --only firestore:rules,hosting
pnpm -C worker exec wrangler deploy   # após ajustar FIREBASE_PROJECT_ID, ALLOWED_EMAILS e ALLOWED_ORIGINS
# o build de produção exige VITE_FIREBASE_* (API_KEY, AUTH_DOMAIN, PROJECT_ID, APP_ID) em .env.production
```

Depois do primeiro deploy, adicione o domínio do Hosting em `ALLOWED_ORIGINS` do Worker (`worker/wrangler.toml`) e publique o Worker de novo.

## Remover uma apresentação publicada

As regras proíbem apagar snapshots pelo app (por desenho). Para remover: Firebase console, Firestore, coleção `snapshots`, abrir o documento do mês e excluir. Registre o motivo no relatório do mês.

## Testes E2E

`pnpm test:e2e` sobe emuladores Auth/Firestore em portas próprias (8180/9199, `firebase.e2e.json`), gera fixtures sintéticas em `e2e/.generated/` e roda o fluxo login, importação, painel e apresentação. Na primeira vez: `pnpm exec playwright install chromium-headless-shell`.
