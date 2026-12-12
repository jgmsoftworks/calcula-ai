---
name: calcula-ai-quality
description: Escolher e executar verificações de qualidade para mudanças na Calcula Aí, incluindo testes de regressão e revisão de segurança. Use ao alterar ou revisar comportamento, permissões, Supabase, receitas, estoque, pagamentos, interface ou infraestrutura de testes do aplicativo.
---

# Qualidade e segurança da Calcula Aí

1. Leia o [AGENTS.md](../../../AGENTS.md) e consulte [qualidade](../../../docs/quality.md) e [ambiente](../../../docs/setup.md). Confira a revisão em uso, o diff e as instruções do domínio afetado.
2. Identifique o comportamento esperado, os fluxos que dependem dele e a falha que uma mudança pode causar. Reaproveite os testes existentes e acrescente regressão quando a cobertura atual não detectar o problema.
3. Selecione as verificações da tabela e execute os comandos na raiz do checkout. Para alterações executáveis, rode também `npm run check`. Rode `npm run test:e2e` para jornadas de navegador afetadas. Em mudanças só de instruções, confira o diff, a descoberta da skill e os links. Use o resultado do workflow Quality no commit ou PR correspondente quando disponível.

| Mudança | Fonte e verificação |
| --- | --- |
| Receitas, rendimentos e salvamento | Leia [salvamento de receitas](../../../docs/atomic-recipe-save.md). Use `npm run test:unit -- <arquivo-ou-filtro>` e, quando mudar persistência, `npm run test:recipe-db`. Considere falha parcial, repetição e conflito de edição. |
| Estoque e movimentações | Leia [editor de estoque](../../../docs/stock-product-editor.md) ou [movimentações](../../../docs/movement-design.md) conforme o fluxo. Rode testes unitários do componente ou regra afetada. Se SQL/RPC mudar, rode `npm run test:database`. Confira entrada, saída, unidade, custo e comportamento após falha conforme a mudança. |
| Acesso, pagamentos e planos | Leia [fluxo de pagamento e acesso](../../../docs/payment-access-flow.md). Rode `npm run test:billing` para checkout, webhook e concessão de acesso, e `npm run test:trial` para regras de período de teste. Confira autorização e o efeito de eventos repetidos quando aplicável. |
| Permissões, RLS, RPCs ou Storage | Revise os pontos de entrada e as políticas do domínio, desde a identidade autenticada até a operação final. Use `npm run test:database` para os contratos SQL afetados e testes da aplicação para a camada chamadora. Valide acesso permitido e negado com contas sintéticas nos pontos alterados. |
| Interface, navegação e responsividade | Rode testes do componente ou rota. Quando mudar a jornada, exercite desktop e celular com `npm run test:e2e` e registre a rota e os estados que efetivamente verificou. |

Em mudanças sensíveis, confira o isolamento entre contas, as validações no backend e a exposição de segredos ou dados pessoais. Para webhooks, confira a validação de assinatura e a idempotência. Siga as áreas protegidas do [AGENTS.md](../../../AGENTS.md). Use mocks, PGlite ou navegador isolado.

Na entrega, indique o escopo revisado, os comandos e resultados, e as verificações pendentes com seu motivo. Em achados de segurança, indique arquivo, comportamento, impacto e correção proposta. Use um canal privado para detalhes sensíveis.
