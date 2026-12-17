import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it } from 'vitest';

// Executa a migration em banco descartável, nunca no remoto.
const sql = readFileSync('supabase/migrations/20261217140000_separar_ferias_decimo_terceiro.sql', 'utf8');
let db: PGlite;
beforeEach(async () => {
  db = new PGlite();
  await db.exec(`create table public.folha_pagamento(id text, user_id text, salario_base numeric,
    ferias_percent numeric default 0, ferias_valor numeric default 0, ativo boolean default true);
    insert into public.folha_pagamento values ('legacy','a',2000,15,300,true), ('other','b',9000,0,0,true);
    create function public.exportar_receitas_painel(p_token_hash text,p_mes text) returns jsonb
    language sql stable security invoker set search_path='' as $$
    select jsonb_build_object('folha_mensal',coalesce(sum(round(coalesce(f.salario_base,0)
      + CASE WHEN coalesce(f.ferias_percent,0)>0 THEN round(coalesce(f.salario_base,0)*f.ferias_percent/100,2) ELSE coalesce(f.ferias_valor,0) END,2)),0))
    from public.folha_pagamento f where f.user_id=p_token_hash and f.ativo $$;`);
  await db.exec(sql);
});
afterEach(async () => { await db.close(); });
async function custo(owner = 'a') {
  return (await db.query<{ valor: number }>(`select (public.exportar_receitas_painel($1,'2026-12')->>'folha_mensal')::float as valor`, [owner])).rows[0].valor;
}
it('defaults preservam legado e a RPC não soma outro titular', async () => {
  expect((await db.query('select ferias_percent,ferias_valor,decimo_terceiro_percent,decimo_terceiro_valor from public.folha_pagamento where id=\'legacy\'')).rows[0])
    .toEqual({ ferias_percent: '15', ferias_valor: '300', decimo_terceiro_percent: '0', decimo_terceiro_valor: '0' });
  expect(await custo()).toBe(2300);
  expect(await custo('b')).toBe(9000);
});
it('separação mantém a soma e aumento aparece exatamente uma vez na RPC', async () => {
  await db.exec("update public.folha_pagamento set ferias_percent=10,ferias_valor=200,decimo_terceiro_percent=5,decimo_terceiro_valor=100 where id='legacy'");
  expect(await custo()).toBe(2300);
  await db.exec("update public.folha_pagamento set decimo_terceiro_percent=10,decimo_terceiro_valor=200 where id='legacy'");
  expect(await custo()).toBe(2400);
});
it('rejeita negativos, NaN e infinito sem mudar o registro', async () => {
  for (const value of ['-1', "'NaN'", "'Infinity'"]) {
    await expect(db.exec(`update public.folha_pagamento set decimo_terceiro_valor=${value} where id='legacy'`)).rejects.toThrow(/não negativos/);
  }
  await expect(db.exec("update public.folha_pagamento set ferias_percent=-1 where id='legacy'")).rejects.toThrow(/não negativos/);
  expect(await custo()).toBe(2300);
});
it('zero e valor fixo são preservados, sem alíquota mínima', async () => {
  await db.exec("update public.folha_pagamento set salario_base=0,ferias_percent=0,ferias_valor=0 where id='legacy'");
  expect(await custo()).toBe(0);
  await db.exec("update public.folha_pagamento set decimo_terceiro_valor=123.45 where id='legacy'");
  expect(await custo()).toBe(123.45);
});
