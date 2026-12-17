import type { Tables } from '@/integrations/supabase/types';

// Contrato complementar enquanto a proposta de schema aguarda aplicação no projeto principal.
// Não altera tipos gerados nem promete que as colunas já existem no banco remoto.
export interface ProvisoesSeparadas {
  decimo_terceiro_percent?: number | null;
  decimo_terceiro_valor?: number | null;
}
export type FolhaPagamentoRow = Tables<'folha_pagamento'> & ProvisoesSeparadas;
