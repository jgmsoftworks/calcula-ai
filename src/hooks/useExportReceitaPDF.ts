import { useRef, useState } from 'react';
import { usePlanGate } from '@/contexts/PlanLimitContext';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

export function useExportReceitaPDF() {
  const [exporting, setExporting] = useState(false);
  const busy = useRef(false);
  const { requestAccess, consumePdfExport } = usePlanGate();

  const exportarReceitaPDF = async (receitaId: string) => {
    if (busy.current) return;
    busy.current = true;
    try {
      setExporting(true);
      if (!await requestAccess('pdf_exports')) return;
      const { gerarFichaReceita } = await import('@/lib/receitaPdf');

      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Usuário não autenticado');

      const { data: profile } = await supabase
        .from('profiles')
        .select('nome_fantasia, cnpj_cpf, telefone_comercial, whatsapp, celular, phone, logo_empresa_url')
        .eq('user_id', user.id)
        .single();

      const { data: receita, error: receitaError } = await supabase
        .from('receitas')
        .select(`
          nome, numero_sequencial, imagem_url, rendimento_valor, rendimento_unidade, peso_unitario,
          tempo_preparo_total, tempo_preparo_unidade, tempo_preparo_mao_obra, conservacao,
          tipos_produto(nome),
          receita_ingredientes(quantidade, produtos(nome, unidade_uso, unidade_compra)),
          receita_embalagens(quantidade, produtos(nome, unidade_uso, unidade_compra)),
          receita_sub_receitas!receita_sub_receitas_receita_id_fkey (
            quantidade,
            sub_receita:receitas!receita_sub_receitas_sub_receita_id_fkey(nome, rendimento_unidade)
          )
        `)
        .eq('user_id', user.id)
        .eq('id', receitaId)
        .single();

      if (receitaError) throw receitaError;
      if (!receita) throw new Error('Receita não encontrada');

      const { data: passos, error: passosError } = await supabase
        .from('receita_passos_preparo')
        .select('descricao')
        .eq('receita_id', receitaId)
        .order('ordem', { ascending: true });

      if (passosError) throw new Error('Não foi possível carregar o modo de preparo. Tente novamente.');

      const { doc, fileName } = await gerarFichaReceita(receita, profile, passos ?? []);
      // Recheck and consume the quota atomically only after the PDF is ready.
      if (!await consumePdfExport()) return;
      doc.save(fileName);

      toast.success('Ficha técnica gerada com sucesso!');
    } catch (error) {
      console.error('Erro ao gerar PDF:', error);
      const errorMessage = error instanceof Error ? error.message : 'Erro desconhecido';
      toast.error(`Erro ao gerar ficha técnica: ${errorMessage}`);
    } finally {
      busy.current = false;
      setExporting(false);
    }
  };

  return { exportarReceitaPDF, exporting };
}
