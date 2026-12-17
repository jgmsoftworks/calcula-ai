# Férias e 13º separados

Base revisada: `9cec55aa`, em 17/12/2026. Publicação exclusiva de João.
Código integrado ao projeto principal sem publicação. O SQL desta alteração também consta em
`supabase/migrations/20261217140000_separar_ferias_decimo_terceiro.sql`.
A aplicação remota depende de autorização específica; nenhum lançamento será redistribuído.

## Regras e contratos

- Férias conservam os valores existentes; 13º ausente/null vale zero. Nada é
  redistribuído ou acrescido automaticamente. Cadastros antigos podem conter
  provisão combinada em férias e exigem revisão manual antes de acrescentar 13º.
- Valores brutos de provisões não editadas são preservados no salvamento; não
  normalizar férias legadas ao editar apenas o cargo. Provisões fixas também
  permanecem ao alterar a base salarial no formulário.
- Ambas as rubricas usam salário bruto como base; percentual positivo prevalece
  sobre o valor fixo (o valor mostrado em reais é o espelho, não outra parcela).
  Cada percentual é arredondado em centavos antes da soma mensal. Não há taxa
  mínima ou obrigatória. A taxa inversa das duas provisões conserva a precisão
  necessária para manter os centavos digitados em reais.
- `src/types/folhaPagamento.ts` complementa o snapshot de tipos gerados. Nenhum
  cliente ou arquivo de tipos gerado foi editado; colunas novas só serão graváveis
  depois da aplicação manual no projeto principal.
- Folha, CustosModal e Markups usam `calcularCustoTotalFuncionario`. O inicializador
  também passa a usá-lo (antes reconstruía o total pela hora arredondada ou salário).
  `MaoObraModal` calcula a hora da folha atual para novas inclusões. Não reescreve
  componentes de mão de obra já salvos nas receitas: são valores persistidos.
- `dashboardData`, `receitasData`, projeção, PDF/Excel e relatórios de receitas usam
  custos de receita/`receita_mao_obra.valor_total` já persistidos: não se soma 13º de
  novo nesses consumidores. Não foi localizada exportação/importação específica
  da folha; backup e `export-my-data` usam `select('*')`, incluindo as novas colunas
  após aplicação. Não alterar essas Edge Functions evita deploy remoto automático.
- A RPC `exportar_receitas_painel(text,text)` recalcula folha mensal para API/painel;
  a proposta abaixo acrescenta somente uma parcela de 13º, mantendo os filtros
  `user_id`, seleção de funcionários, autorização, grants e demais fórmulas.
  As quatro migrations históricas com férias são versões dessa mesma RPC e não
  devem ser editadas/reaplicadas. Triggers de auditoria e snapshot de receita não
  recalculam essas rubricas; mantêm seus contratos existentes.
- A lista/formulário da folha são isolados por conta; UPDATE/DELETE incluem tanto
  `id` quanto `user_id`. Não há alterações de RLS ou permissões.

## Ordem segura — somente no projeto principal

1. Revisar equivalência da RPC remota com a definição local mais recente em
   `20261118121000_detalhamento_credito_painel.sql`; não presumir histórico remoto
   equivalente. Exportar definição e grants para reversão, sem dados pessoais.
2. Validar a nova migration em ambiente descartável primeiro. Não usar
   db push/reset/replay/repair. A transação abaixo não faz UPDATE/backfill.
3. Aplicar a migration manualmente antes de publicar o frontend. Validar defaults,
   RPC, RLS preservada e isolamento em ambiente de teste; gerar tipos pelo fluxo
   oficial e remover o complemento apenas quando o snapshot cobrir as colunas.
4. João decide a publicação manual. Antes da migration,
   este frontend pode ler legados, mas salvar com as colunas novas falhará: não
   suprimir silenciosamente 13º nem publicar o frontend antes do schema.
5. Revisão dos legados é decisão separada por conta/pessoa. Nenhuma mudança de
   salário, lançamento, backfill ou reprecificação global é parte desta entrega.

## SQL da migration

O bloco protege a alteração da RPC com uma âncora única; se a definição divergir
ou já incluir 13º, falha e exige revisão. Preserva atributos e grants da função.
A validação das férias só é acionada na criação ou mudança das próprias férias,
para não exigir correção de dados antigos em alterações sem relação.

```sql
BEGIN;
ALTER TABLE public.folha_pagamento
  ADD COLUMN decimo_terceiro_percent numeric NOT NULL DEFAULT 0,
  ADD COLUMN decimo_terceiro_valor numeric NOT NULL DEFAULT 0;
COMMENT ON COLUMN public.folha_pagamento.decimo_terceiro_percent IS
  'Provisão independente sobre salário bruto. Zero inicial; revisar férias legadas combinadas manualmente, sem redistribuição automática.';
COMMENT ON COLUMN public.folha_pagamento.decimo_terceiro_valor IS
  'Valor fixo quando percentual é zero; não somar ao espelho percentual. Zero inicial.';

CREATE FUNCTION public.validar_provisoes_folha() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
  IF NEW.decimo_terceiro_percent < 0 OR NEW.decimo_terceiro_valor < 0
    OR NEW.decimo_terceiro_percent::text IN ('NaN','Infinity','-Infinity')
    OR NEW.decimo_terceiro_valor::text IN ('NaN','Infinity','-Infinity') THEN
    RAISE EXCEPTION '13º deve conter números finitos não negativos.' USING ERRCODE='22023';
  END IF;
  IF TG_OP='INSERT' OR NEW.ferias_percent IS DISTINCT FROM OLD.ferias_percent
    OR NEW.ferias_valor IS DISTINCT FROM OLD.ferias_valor THEN
    IF NEW.ferias_percent < 0 OR NEW.ferias_valor < 0
      OR NEW.ferias_percent::text IN ('NaN','Infinity','-Infinity')
      OR NEW.ferias_valor::text IN ('NaN','Infinity','-Infinity') THEN
      RAISE EXCEPTION 'Férias devem conter números finitos não negativos.' USING ERRCODE='22023';
    END IF;
  END IF;
  RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION public.validar_provisoes_folha() FROM PUBLIC;
CREATE TRIGGER validar_provisoes_folha
  BEFORE INSERT OR UPDATE ON public.folha_pagamento
  FOR EACH ROW EXECUTE FUNCTION public.validar_provisoes_folha();

DO $patch$
DECLARE
  definicao text;
  ancora text := '+ CASE WHEN coalesce(f.ferias_percent,0)>0 THEN round(coalesce(f.salario_base,0)*f.ferias_percent/100,2) ELSE coalesce(f.ferias_valor,0) END';
  parcela text := E'\n      + CASE WHEN coalesce(f.decimo_terceiro_percent,0)>0 THEN round(coalesce(f.salario_base,0)*f.decimo_terceiro_percent/100,2) ELSE coalesce(f.decimo_terceiro_valor,0) END';
BEGIN
  definicao := pg_get_functiondef('public.exportar_receitas_painel(text,text)'::regprocedure);
  IF strpos(definicao,'decimo_terceiro_') > 0
    OR (length(definicao)-length(replace(definicao,ancora,''))) / length(ancora) <> 1 THEN
    RAISE EXCEPTION 'Definição da RPC divergente; revisar antes de aplicar.';
  END IF;
  EXECUTE replace(definicao,ancora,ancora||parcela);
END;
$patch$;
COMMIT;
```

## Reversão

Antes de uso real, voltar o frontend ao commit anterior e restaurar a definição
original da RPC registrada na etapa 1, preservando seus grants. As colunas podem
permanecer aditivas, sem perda de dados. Se houver 13º preenchido após publicação,
não voltar cálculos cegamente: primeiro decidir como preservar seus custos e
exportar as rubricas por processo autorizado. Não excluir colunas nem transferir
valores para férias automaticamente. A proposta não recalcula `custo_por_hora`
em importações/API externas: esses chamadores continuam responsáveis por enviar
o custo derivado coerente, como já eram antes; novos lançamentos pela interface
usam o helper atualizado.

## Validação

Navegador Python/Chromium no servidor local: desktop 1280×1800 e celular
390×844 passaram para rubricas separadas, custo legado preservado, salvamento
sintético, largura do modal e edição em reais com centavos. Testes Node
usam o runner sem rede; SQL usa PGlite descartável; navegador usa a fixture de
isolamento com respostas sintéticas. Isso não valida serviço remoto, sessão real,
RLS remota nem aplicação da migration. Nenhum dado de cliente foi usado.

## Arquivos desta entrega

- `src/components/custos/FolhaPagamento.tsx`: rubricas, espelhos, preservação de
  valores não editados, validação e isolamento por conta; jornada decimal salva
  de acordo com o mesmo divisor usado no cálculo (4,33 não vira 4).
- `src/lib/folhaPagamentoUtils.ts`: 13º na soma canônica e helper de custo-hora.
- `src/types/folhaPagamento.ts`: contrato complementar, sem alterar tipos gerados.
- `src/hooks/useMarkupInitializer.tsx`: soma mensal canônica em vez de reconstruir
  pela hora arredondada.
- `src/components/receitas/MaoObraModal.tsx`: custo-hora atual em novas inclusões.
- `src/lib/__tests__/folhaPagamentoUtils.test.ts`,
  `src/components/custos/__tests__/FolhaPagamento.test.tsx`,
  `src/components/precificacao/__tests__/CustosModal.effects.test.tsx`: regressões
  sintéticas de fórmulas e integração.
- `supabase/tests/folha-provisoes.test.ts`: migration exercitada em PGlite, sem
  alteração de políticas.
- `e2e/folha-provisoes.spec.ts` e `e2e/fixtures/folha-provisoes.{html,tsx}`:
  jornada com funcionário e requisições sintéticos, fixture de rede bloqueada.
- Este documento e a migration: contrato, pendências e aplicação.

As fontes históricas de férias e `src/integrations/supabase/types.ts` permanecem
intactas. Nenhuma Edge Function foi editada ou publicada. O teste SQL não é prova
contra o schema completo remoto; a âncora da RPC precisa revisão no projeto
principal. O backup existente tem seus limites anteriores (até 1000 registros
para conteúdo completo); não ampliamos ou mudamos esse comportamento.
