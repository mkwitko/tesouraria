# Redesign visual — referência "OripioFin" (Dribbble)

Status: aprovado (usuário escolheu a referência 4 em 2026-11-30). Imagem local: `.playwright-mcp/ref-4.jpg` (não versionada).

## Intenção
Deixar o painel com cara de produto financeiro moderno, mantendo o mesmo conteúdo e as regras (caixa ≠ conta, nunca somados; apresentação sem nomes). Só visual e layout; nenhuma regra de cálculo muda.

## Linguagem visual
- Fundo da página cinza claro (#F3F4F6); conteúdo em cartões brancos, raio 16px, borda 1px #E5E7EB, sombra mínima.
- Cor de destaque única: verde escuro (#0F6B45 aprox.), com gradiente suave no cartão principal. Positivo verde, negativo vermelho, atenção âmbar — sempre com texto/ícone, nunca só cor.
- Tipografia Inter (Google Fonts), números grandes (28–36px) nos valores principais, `tabular-nums`.
- Ícones de linha (lucide-react) em quadrados arredondados.

## Layout
- **Menu lateral** com logo "Tesouraria", grupos: Principal (Painel, Meses, Receitas, Despesas), Gestão (Sócios, Caixas, Projeção), Dados (Importar, Documentos, Apresentações), Geral (Configurações, Sair). Item ativo em pílula escura. No celular vira gaveta.
- **Cabeçalho**: trilha (Tesouraria › Página), seletor de mês, botão verde "Gerar apresentação".
- **Painel**:
  1. Três cartões no topo: "Saldo em contas" (cartão verde em destaque), "Resultado do mês" (com variação % sobre o mês anterior), "Saúde financeira" (status + meses de reserva). Rodapé de cada cartão com link "Ver detalhes →".
  2. "Caixas" no estilo "My Wallet": grade 2×2 de mini-cartões (nome, saldo, status ativo/inativo), botão "+ Nova caixa". Rótulo claro de que caixas são destinação gerencial, separadas das contas.
  3. "Fluxo de caixa": barras mensais, mês selecionado em verde escuro com gradiente, demais em verde pálido, tooltip escuro com receita/despesa/resultado; alternância Mensal/Anual.
  4. "Movimentos recentes": tabela limpa com busca e filtro, categoria e caixa em etiquetas.
- Demais páginas reutilizam os mesmos componentes (cartão, tabela, etiqueta, cabeçalho de página com título + subtítulo + ações).

## Fora de escopo
Modo escuro, novas métricas, mudanças de regra. Apresentação em tela cheia mantém seu estilo próprio, só ajusta cores para a mesma paleta.

## Meta de qualidade
Executar o fluxo completo do skill `impeccable` (direção, construção, revisão final, documentação em DESIGN.md) e mirar nota ≥ 36/40 na revisão sempre que possível; abaixo disso, corrigir e reavaliar antes de publicar.
