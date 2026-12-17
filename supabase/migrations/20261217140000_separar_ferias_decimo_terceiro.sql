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
