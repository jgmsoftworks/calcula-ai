import type { FaturamentoPersistido } from '@/types/configurations';
import { localizeText } from '@/i18n/localizeText';
import { useTranslation as usePortugalTranslation } from 'react-i18next';
import { getBusinessRegion, currencySymbol } from '@/lib/business-region';
import { usePlanGate } from '@/contexts/PlanLimitContext';
import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { NumericInputPtBr } from '@/components/ui/numeric-input-ptbr';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from '@/components/ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Calculator, Plus, Trash2, Edit2, Check, X, Info, Settings, Loader2, AlertTriangle } from 'lucide-react';
import { useOptimizedUserConfigurations } from '@/hooks/useOptimizedUserConfigurations';
import { useToast } from '@/hooks/use-toast';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { CustosModal } from './CustosModal';
import { supabase } from '@/integrations/supabase/client';
import { calcularCustoTotalFuncionario } from '@/lib/folhaPagamentoUtils';
import { useAuth } from '@/hooks/useAuth';
import { usePlanLimits } from '@/hooks/usePlanLimits';
import { PlanRestrictedArea } from '@/components/planos/PlanRestrictedArea';
import { formatBRL, formatNumber } from '@/lib/formatters';
import {
  calculateMarkupMultiplier,
  MARKUP_PERCENTAGE_LIMIT,
  isValidMarkupPercentageTotal,
  maxAllowedProfitPercentage,
  sumMarkupPercentages,
} from '@/lib/markupMath';

const blocoSubreceita: MarkupBlock = {
    id: 'subreceita-fixo',
    nome: 'subreceita',
    gastoSobreFaturamento: 0,
    impostos: 0,
    taxasMeiosPagamento: 0,
    comissoesPlataformas: 0,
    outros: 0,
    valorEmReal: 0,
    lucroDesejado: 0,
    periodo: 'todos'
  };


interface MarkupBlock {
  id: string;
  nome: string;
  gastoSobreFaturamento: number;
  impostos: number;
  taxasMeiosPagamento: number;
  comissoesPlataformas: number;
  outros: number;
  valorEmReal: number;
  lucroDesejado: number;
  periodo: string;
}

interface CalculatedMarkup {
  gastoSobreFaturamento: number;
  impostos: number;
  taxasMeiosPagamento: number;
  comissoesPlataformas: number;
  outros: number;
  valorEmReal: number;
}

interface MarkupsProps {
  globalPeriod?: string;
}

export function Markups({ globalPeriod = "12" }: MarkupsProps) {
  usePortugalTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [blocos, setBlocos] = useState<MarkupBlock[]>([]);
  const [modalEdicaoNome, setModalEdicaoNome] = useState(false);
  const [blocoEditandoNome, setBlocoEditandoNome] = useState<MarkupBlock | null>(null);
  const [nomeTemp, setNomeTemp] = useState('');
  const [salvandoNome, setSalvandoNome] = useState(false);
  const [blocoParaExcluir, setBlocoParaExcluir] = useState<MarkupBlock | null>(null);
  const [excluindoBloco, setExcluindoBloco] = useState(false);
  const [calculatedMarkups, setCalculatedMarkups] = useState<Map<string, CalculatedMarkup>>(new Map());
  const [faturamentosHistoricos, setFaturamentosHistoricos] = useState<Array<{ data: string; valor: number }>>([]);
  
  // Estados para configuração
  const [modalConfiguracaoAberto, setModalConfiguracaoAberto] = useState(false);
  const [blocoConfigurandoId, setBlocoConfigurandoId] = useState<string | null>(null);
  
  // Referência estável para evitar loops de dependência
  const blocosRef = useRef<MarkupBlock[]>([]);
  useEffect(() => {
    blocosRef.current = blocos;
  }, [blocos]);
  
  const { loadConfiguration, saveConfiguration, invalidateCache } = useOptimizedUserConfigurations();
  const { toast } = useToast();
  const { user } = useAuth();
  const { planInfo } = usePlanLimits();
  const { requestAccess } = usePlanGate();
  const [checkingPlan, setCheckingPlan] = useState(false);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);
  const isMarkupSaving = useRef<boolean>(false);

  // Bloco fixo para subreceita


  // Mapeamento de categorias - MESMA LÓGICA DO MODAL
  const categoriasMap = useMemo(() => {
    return {
      'impostos': new Set(['ICMS', 'ISS', 'PIS/COFINS', 'IRPJ/CSLL', 'IPI']),
      'meios_pagamento': new Set(['Cartão de débito', 'Cartão de crédito', 'Boleto bancário', 'PIX', 'Gateway de pagamento']),
      'comissoes': new Set(['Marketing', 'Aplicativo de delivery', 'Plataforma SaaS', 'Colaboradores (comissão)'])
    };
  }, []);

  const getCategoriaByNome = useCallback((nome: string): 'impostos' | 'meios_pagamento' | 'comissoes' | 'outros' => {
    if (categoriasMap.impostos.has(nome)) return 'impostos';
    if (categoriasMap.meios_pagamento.has(nome)) return 'meios_pagamento';
    if (categoriasMap.comissoes.has(nome)) return 'comissoes';
    return 'outros';
  }, [categoriasMap]);

  // Buscar faturamentos históricos - mesma lógica do MediaFaturamento
  const buscarFaturamentos = useCallback(async () => {
    if (!user?.id) return;

    try {
      // Carregar faturamentos históricos do mesmo lugar que MediaFaturamento
      const configFaturamentos = await loadConfiguration<FaturamentoPersistido[]>('faturamentos_historicos');
      if (configFaturamentos && Array.isArray(configFaturamentos)) {
        const faturamentos = configFaturamentos.map((f) => ({
          data: f.mes, // Usar campo 'mes' como data
          valor: f.valor
        }));
        setFaturamentosHistoricos(faturamentos);
      } else {
        setFaturamentosHistoricos([]);
      }
    } catch (error) {
      console.error('Erro ao buscar faturamentos:', error);
      setFaturamentosHistoricos([]);
    }
  }, [user?.id, loadConfiguration]);

  // Função helper para calcular valor baseado no período de um bloco específico
  const calcularValorPeriodoBloco = useCallback((periodo: string) => {
    if (faturamentosHistoricos.length === 0) return 0;

    // Se for "todos", calcula a média de todos os lançamentos
    if (periodo === 'todos') {
      const totalFaturamentos = faturamentosHistoricos.reduce((acc, f) => acc + f.valor, 0);
      return totalFaturamentos / faturamentosHistoricos.length;
    }

    // Para outros períodos, calcula a média
    const mesesAtras = parseInt(String(periodo), 10);
    const dataLimite = new Date();
    dataLimite.setMonth(dataLimite.getMonth() - mesesAtras);
    
    const faturamentosSelecionados = faturamentosHistoricos.filter(f => new Date(f.data) >= dataLimite);

    if (faturamentosSelecionados.length === 0) return 0;

    const totalFaturamento = faturamentosSelecionados.reduce((acc, f) => acc + f.valor, 0);
    const media = totalFaturamento / faturamentosSelecionados.length;
    return media;
  }, [faturamentosHistoricos]);

  // Função helper para obter label do período
  const getPeriodoLabel = useCallback((periodo: string) => {
    switch (periodo) {
      case '1': return 'último mês';
      case '3': return 'últimos 3 meses';
      case '6': return 'últimos 6 meses';
      case '12': return 'últimos 12 meses';
      case 'todos': return 'média de todos os períodos';
      default: return 'últimos 12 meses';
    }
  }, []);

  // Buscar faturamentos ao carregar componente
  useEffect(() => {
    buscarFaturamentos();
  }, [buscarFaturamentos]);

  // Função ÚNICA para carregar e calcular configurações salvas
  const carregarConfiguracoesSalvas = useCallback(async () => {
    const blocosAtuais = blocosRef.current;
    if (!user?.id || blocosAtuais.length === 0) {
      console.log('⏳ Aguardando carregamento...');
      return;
    }

    console.log('🔄 Carregando configurações salvas para', blocosAtuais.length, 'blocos com período:', globalPeriod);

    const novosCalculatedMarkups = new Map<string, CalculatedMarkup>();

    // Buscar dados uma só vez para todos os blocos (Isso está ótimo para performance)
    const [{ data: despesasFixas }, { data: folhaPagamento }, { data: encargosVenda }] = await Promise.all([
        supabase.from('despesas_fixas').select('*').eq('user_id', user.id),
        supabase.from('folha_pagamento').select('*').eq('user_id', user.id),
        supabase.from('encargos_venda').select('*').eq('user_id', user.id)
    ]);

    // Carrega todos os faturamentos aqui, mas o cálculo será feito dentro do loop.
    const faturamentosConfig = await loadConfiguration<FaturamentoPersistido[]>('faturamentos_historicos');
    const todosFaturamentos = (faturamentosConfig && Array.isArray(faturamentosConfig))
        ? faturamentosConfig.map((f) => ({ ...f, mes: new Date(f.mes) }))
        : [];

    console.log('📊 Dados base para cálculo (período:', globalPeriod, '):', {
        despesasFixas: despesasFixas?.length,
        folhaPagamento: folhaPagamento?.length,
        encargosVenda: encargosVenda?.length,
        totalFaturamentos: todosFaturamentos.length
    });

    // Processar cada bloco individualmente
    for (const bloco of blocosAtuais) {
        const configKey = `checkbox-states-${bloco.id}`;
        const config = await loadConfiguration<Record<string, boolean>>(configKey);
        
        console.log(`📋 Processando ${bloco.nome} com configuração:`, config);

        // Lógica de cálculo do valor de faturamento baseado no período individual do bloco
        let valorFaturamento = 0;
        
        // Use o período individual do bloco (subreceita sempre usa "todos")
        const periodoSelecionado = bloco.id === 'subreceita-fixo' ? 'todos' : (bloco.periodo || '12');
        
        if (periodoSelecionado === 'todos') {
            // Para "todos": calcular a média de todos os lançamentos
            if (todosFaturamentos.length > 0) {
                const totalFaturamentos = todosFaturamentos.reduce((acc: number, f) => acc + f.valor, 0);
                valorFaturamento = totalFaturamentos / todosFaturamentos.length;
            }
        } else {
            // Para outros períodos: calcular a média
            const mesesAtras = parseInt(String(periodoSelecionado), 10);
            // Normaliza para o dia 1 do mês inicial da janela (evita off-by-one)
            const hoje = new Date();
            const dataLimite = new Date(hoje.getFullYear(), hoje.getMonth() - mesesAtras + 1, 1);

            const faturamentosFiltrados = todosFaturamentos.filter((f) => f.mes >= dataLimite);
            
            if (faturamentosFiltrados.length > 0) {
                const total = faturamentosFiltrados.reduce((acc: number, f) => acc + f.valor, 0);
                valorFaturamento = total / faturamentosFiltrados.length;
            }
        }
        
        console.log(`📅 Para o bloco "${bloco.nome}" com período "${periodoSelecionado}", o valor de faturamento é: ${valorFaturamento}`);

        if (config && typeof config === 'object' && Object.keys(config).length > 0) {
            
            let gastosSobreFaturamento = 0;
            
            // Somar despesas fixas marcadas como "Considerar" E ATIVAS
            const despesasConsideradas = despesasFixas ? despesasFixas.filter(d => config[d.id] && d.ativo) : [];
            const totalDespesasFixas = despesasConsideradas.reduce((acc, despesa) => acc + Number(despesa.valor), 0);
            
            // Somar folha de pagamento marcada como "Considerar" E ATIVA
            const folhaConsiderada = folhaPagamento ? folhaPagamento.filter(f => config[f.id] && f.ativo) : [];
            const totalFolhaPagamento = folhaConsiderada.reduce((acc, funcionario) => {
                // Custo total mensal real (salário + encargos), via helper compartilhado
                return acc + calcularCustoTotalFuncionario(funcionario);
            }, 0);
            
            const totalGastos = totalDespesasFixas + totalFolhaPagamento;
            
            // Calcular porcentagem sobre o valor de faturamento ESPECÍFICO deste bloco
            if (valorFaturamento > 0 && totalGastos > 0) {
                gastosSobreFaturamento = (totalGastos / valorFaturamento) * 100;
            }

            console.log(`💰 Cálculo detalhado para ${bloco.nome}:`, {
                totalGastos,
                valorFaturamento,
                gastosSobreFaturamento
            });

            // O restante da lógica permanece o mesmo...
            const encargosConsiderados = encargosVenda ? encargosVenda.filter(e => config[e.id] && e.ativo) : [];
            const valorEmReal = encargosConsiderados.reduce((acc, encargo) => acc + Number(encargo.valor_fixo || 0), 0);
            
            const categorias = encargosConsiderados.reduce((acc, encargo) => {
                const categoria = getCategoriaByNome(encargo.nome);
                const valor = Number(encargo.valor_percentual || 0);
                
                switch (categoria) {
                    case 'impostos': acc.impostos += valor; break;
                    case 'meios_pagamento': acc.taxasMeiosPagamento += valor; break;
                    case 'comissoes': acc.comissoesPlataformas += valor; break;
                    case 'outros': acc.outros += valor; break;
                }
                return acc;
            }, {
                gastoSobreFaturamento: Math.round(gastosSobreFaturamento * 100) / 100,
                impostos: 0,
                taxasMeiosPagamento: 0,
                comissoesPlataformas: 0,
                outros: 0,
                valorEmReal: valorEmReal
            });

            novosCalculatedMarkups.set(bloco.id, categorias);
            console.log(`✅ Markup final calculado para ${bloco.nome}:`, categorias);

        } else {
            console.log(`⚠️ Sem configuração válida para ${bloco.nome}, usando valores zerados`);
            novosCalculatedMarkups.set(bloco.id, {
                gastoSobreFaturamento: 0,
                impostos: 0,
                taxasMeiosPagamento: 0,
                comissoesPlataformas: 0,
                outros: 0,
                valorEmReal: 0
            });
        }
    }
    
    // Garantir que sub-receita sempre tenha valores calculados
    if (!novosCalculatedMarkups.has('subreceita-fixo')) {
        console.log('✅ Adicionando valores padrão para sub-receita');
        novosCalculatedMarkups.set('subreceita-fixo', {
            gastoSobreFaturamento: 0,
            impostos: 0,
            taxasMeiosPagamento: 0,
            comissoesPlataformas: 0,
            outros: 0,
            valorEmReal: 0
        });
    }
    
    if (novosCalculatedMarkups.size > 0) {
        setCalculatedMarkups(novosCalculatedMarkups);
        console.log('✅ Configurações salvas aplicadas com sucesso para todos os blocos!');
    }
  }, [user?.id, loadConfiguration, getCategoriaByNome, globalPeriod]);

  const abrirConfiguracaoCompleta = useCallback((blocoId: string) => {
    if (blocoId === 'subreceita-fixo') return;
    setBlocoConfigurandoId(blocoId);
    setModalConfiguracaoAberto(true);
  }, []);

  useEffect(() => {
    const carregarBlocos = async () => {
      try {
        const config = await loadConfiguration<MarkupBlock[]>('markups_blocos');
        let blocosCarregados: MarkupBlock[] = [];
        
        if (config && Array.isArray(config)) {
          blocosCarregados = config;
        }
        
        // ✅ GARANTIR que o bloco de sub-receita esteja sempre presente
        const temSubreceita = blocosCarregados.some(b => b.id === 'subreceita-fixo');
        
        if (!temSubreceita) {
          // Adicionar bloco de sub-receita ao início da lista
          blocosCarregados = [blocoSubreceita, ...blocosCarregados];
        }
        
        setBlocos(blocosCarregados);
        console.log('📦 Blocos carregados:', blocosCarregados.length);
      } catch (error) {
        console.error('Erro ao carregar blocos:', error);
        // Em caso de erro, garantir que pelo menos o bloco de sub-receita existe
        setBlocos([blocoSubreceita]);
      }
    };
    carregarBlocos();
  }, [loadConfiguration]);
  
  // Carregar/recalcular configurações quando blocos ou usuário mudarem
  useEffect(() => {
    if (blocos.length > 0 && user?.id) {
      console.log('🎯 Executando cálculo dos markups (trigger: blocos/user)...');
      carregarConfiguracoesSalvas();
    }
  }, [blocos.length, user?.id, carregarConfiguracoesSalvas]);

  // Salvar no banco quando calculatedMarkups for atualizado (com debounce para evitar loops)



  // Real-time updates: escutar mudanças na tabela user_configurations (com proteção contra loops)
  useEffect(() => {
    if (!user?.id) return;

    console.log('🔄 Configurando real-time updates para configurações de markup');
    
    const channel = supabase
      .channel('user-configurations-markups')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'user_configurations',
          filter: `user_id=eq.${user.id}`
        },
        (payload) => {
          console.log('🔔 Real-time update recebida:', payload);
          
          // Verificar se é uma mudança relacionada aos nossos dados
          const configType = ('type' in payload.new ? payload.new.type : undefined) || ('type' in payload.old ? payload.old.type : undefined);
          if (configType && (
                configType.includes('checkbox-states-') ||
                configType === 'faturamentos_historicos' ||
                configType.includes('despesas_fixas') ||
                configType.includes('folha_pagamento') ||
                configType.includes('encargos_venda'))) {
             
            console.log('🔃 Recarregando configurações devido à mudança em tempo real');
            
            // Invalidar cache para forçar recarregamento
            invalidateCache();
            
            // ✅ NOVO: Aguardar salvamento atual terminar antes de recarregar
            if (isMarkupSaving.current) {
              console.log('⏸️ Aguardando salvamento terminar...');
              const checkInterval = setInterval(() => {
                if (!isMarkupSaving.current) {
                  clearInterval(checkInterval);
                  carregarConfiguracoesSalvas();
                }
              }, 100);
            } else {
              carregarConfiguracoesSalvas();
            }
          }
        }
      )
      .subscribe();

    return () => {
      console.log('🔌 Desconectando real-time updates');
      supabase.removeChannel(channel);
    };
  }, [user?.id, invalidateCache, carregarConfiguracoesSalvas]);

  // Limpar timeouts ao desmontar
  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const salvarMarkupsNoBanco = useCallback(async (blocos: MarkupBlock[]) => {
    if (!user?.id || isMarkupSaving.current) return;

    try {
      isMarkupSaving.current = true;
      console.log('💾 [SALVAR MARKUPS] Iniciando salvamento no banco...', blocos.length);
      
      // Sincronização nunca exclui registros por ausência na lista local.
      // Somente a exclusão confirmada do bloco pode apagar um markup.
      // ✅ UPSERT individual para cada markup (evita sumiço temporário)
      const uniqueBlocos = blocos.filter((bloco, index, self) => 
        index === self.findIndex(b => b.nome === bloco.nome)
      );

      for (const bloco of uniqueBlocos) {
        const calculated = calculatedMarkups.get(bloco.id);
        
        // ✅ NOVA LÓGICA: Para sub-receita, sempre usar markup 1.0 mesmo sem calculated
        if (!calculated && bloco.id !== 'subreceita-fixo') {
          console.log(`⚠️ [SALVAR MARKUPS] Valores calculados não encontrados para ${bloco.nome}`);
          continue;
        }
        
        // Para sub-receita, garantir valores padrão se não houver calculated
        const calculatedFinal = calculated || {
          gastoSobreFaturamento: 0,
          impostos: 0,
          taxasMeiosPagamento: 0,
          comissoesPlataformas: 0,
          outros: 0,
          valorEmReal: 0
        };

        // Buscar configuração salva para este bloco
        const configKey = `checkbox-states-${bloco.id}`;
        const config = await loadConfiguration<Record<string, boolean>>(configKey);
        
        // Buscar IDs selecionados das tabelas relacionadas
        const despesasFixasSelecionadas = [];
        const folhaPagamentoSelecionada = [];
        const encargosVendaSelecionados = [];
        
        if (config && typeof config === 'object') {
          // Buscar todos os dados para mapear os IDs corretamente
          const [{ data: despesasFixas }, { data: folhaPagamento }, { data: encargosVenda }] = await Promise.all([
            supabase.from('despesas_fixas').select('id').eq('user_id', user.id).eq('ativo', true),
            supabase.from('folha_pagamento').select('id').eq('user_id', user.id).eq('ativo', true),
            supabase.from('encargos_venda').select('id').eq('user_id', user.id).eq('ativo', true)
          ]);

          // Filtrar IDs selecionados
          despesasFixas?.forEach(item => {
            if (config[item.id]) despesasFixasSelecionadas.push(item.id);
          });
          
          folhaPagamento?.forEach(item => {
            if (config[item.id]) folhaPagamentoSelecionada.push(item.id);
          });
          
          encargosVenda?.forEach(item => {
            if (config[item.id]) encargosVendaSelecionados.push(item.id);
          });
        }

        // Calcular markup ideal somente para configurações matematicamente válidas.
        const totalEncargos = sumMarkupPercentages(
          calculatedFinal.gastoSobreFaturamento,
          calculatedFinal.impostos,
          calculatedFinal.taxasMeiosPagamento,
          calculatedFinal.comissoesPlataformas,
          calculatedFinal.outros,
        );
        const totalPercentuais = sumMarkupPercentages(totalEncargos, bloco.lucroDesejado);

        if (bloco.id !== 'subreceita-fixo' && !isValidMarkupPercentageTotal(totalPercentuais)) {
          console.warn(
            `⚠️ [SALVAR MARKUPS] Bloco "${bloco.nome}" não salvo: total de ${totalPercentuais.toFixed(2)}% precisa ficar abaixo de 100%.`,
          );
          continue;
        }

        // Sub-receita sempre tem markup 1.0 (sem lucro).
        const markupIdealCorreto = bloco.id === 'subreceita-fixo'
          ? 1.0
          : (calculateMarkupMultiplier(totalPercentuais) ?? 1.0);

        const markupData = {
          user_id: user.id,
          nome: bloco.nome,
          tipo: bloco.id === 'subreceita-fixo' ? 'sub_receita' : 'normal',
          periodo: bloco.periodo,
          margem_lucro: bloco.lucroDesejado,
          gasto_sobre_faturamento: calculatedFinal.gastoSobreFaturamento,
          encargos_sobre_venda: calculatedFinal.impostos + calculatedFinal.taxasMeiosPagamento + calculatedFinal.comissoesPlataformas + calculatedFinal.outros,
          markup_ideal: markupIdealCorreto,
          markup_aplicado: markupIdealCorreto,
          // NOTE: preco_sugerido guarda o "valor em real" (taxa fixa) por compatibilidade.
          // TODO: migrar para coluna dedicada `valor_em_real` numa próxima iteração.
          preco_sugerido: calculatedFinal.valorEmReal,
          despesas_fixas_selecionadas: despesasFixasSelecionadas,
          folha_pagamento_selecionada: folhaPagamentoSelecionada,
          encargos_venda_selecionados: encargosVendaSelecionados,
          ativo: true
        };

        console.log(`💾 [SALVAR MARKUPS] Salvando/atualizando ${bloco.nome}:`, {
          ...markupData,
          detalhesCalculados: {
            gastoSobreFaturamento: calculatedFinal.gastoSobreFaturamento,
            impostos: calculatedFinal.impostos,
            taxasMeiosPagamento: calculatedFinal.taxasMeiosPagamento,
            comissoesPlataformas: calculatedFinal.comissoesPlataformas,
            outros: calculatedFinal.outros,
            valorEmReal: calculatedFinal.valorEmReal
          }
        });

        // ✅ UPSERT: INSERT com ON CONFLICT UPDATE
        await supabase
          .from('markups')
          .upsert(markupData, {
            onConflict: 'user_id,nome',
            ignoreDuplicates: false
          });

        // Salvar configuração individual para o tooltip
        const configIndividual = {
          periodo: bloco.periodo,
          gastoSobreFaturamento: calculatedFinal.gastoSobreFaturamento,
          impostos: calculatedFinal.impostos,
          taxas: calculatedFinal.taxasMeiosPagamento,
          comissoes: calculatedFinal.comissoesPlataformas,
          outros: calculatedFinal.outros,
          valorEmReal: calculatedFinal.valorEmReal,
          // ✅ CORREÇÃO: Incluir lucroDesejado e markupIdeal na configuração individual
          lucroDesejado: bloco.lucroDesejado,
          markupIdeal: markupIdealCorreto
        };

        const tooltipConfigKey = `markup_${bloco.nome.toLowerCase().replace(/\s+/g, '_')}`;
        await saveConfiguration(tooltipConfigKey, configIndividual);
        console.log(`💾 [SALVAR MARKUPS] Configuração individual salva para tooltip: ${tooltipConfigKey}`, configIndividual);

        // Sincronizar com user_configurations - atualizar bloco com valores calculados
        const configBlocosAtualizados = [...blocos];
        const blocoIndex = configBlocosAtualizados.findIndex(b => b.id === bloco.id);
        if (blocoIndex >= 0) {
          configBlocosAtualizados[blocoIndex] = {
            ...configBlocosAtualizados[blocoIndex],
            gastoSobreFaturamento: calculatedFinal.gastoSobreFaturamento,
            impostos: calculatedFinal.impostos,
            taxasMeiosPagamento: calculatedFinal.taxasMeiosPagamento,
            comissoesPlataformas: calculatedFinal.comissoesPlataformas,
            outros: calculatedFinal.outros,
            valorEmReal: calculatedFinal.valorEmReal
          };
        }
      }

      // Sincronizar configurações atualizadas com user_configurations
      try {
        const configBlocosAtualizados = blocos.map(bloco => {
          const calculated = calculatedMarkups.get(bloco.id);
          if (calculated) {
            return {
              ...bloco,
              gastoSobreFaturamento: calculated.gastoSobreFaturamento,
              impostos: calculated.impostos,
              taxasMeiosPagamento: calculated.taxasMeiosPagamento,
              comissoesPlataformas: calculated.comissoesPlataformas,
              outros: calculated.outros,
              valorEmReal: calculated.valorEmReal
            };
          }
          return bloco;
        });
        
        await saveConfiguration('markups_blocos', configBlocosAtualizados);
        console.log('🔄 [SALVAR MARKUPS] Configurações sincronizadas com user_configurations');
      } catch (error) {
        console.error('❌ [SALVAR MARKUPS] Erro ao sincronizar configurações:', error);
      }

      console.log('✅ [SALVAR MARKUPS] Markups salvos no banco de dados com sucesso!');
    } catch (error) {
      console.error('❌ [SALVAR MARKUPS] Erro ao salvar markups no banco:', error);
    } finally {
      isMarkupSaving.current = false;
    }
  }, [calculatedMarkups, loadConfiguration, saveConfiguration, user?.id]);

  const salvarBlocos = useCallback(async (novosBlocos: MarkupBlock[]) => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }

    debounceRef.current = setTimeout(async () => {
      try {
        await saveConfiguration('markups_blocos', novosBlocos);
        // Salvar também no banco de dados
        await salvarMarkupsNoBanco(novosBlocos);
      } catch (error) {
        console.error('Erro ao salvar blocos:', error);
      }
    }, 800);
  }, [salvarMarkupsNoBanco, saveConfiguration]);



  useEffect(() => {
    if (calculatedMarkups.size > 0 && blocos.length > 0 && user?.id && !isMarkupSaving.current) {
      console.log('💾 Salvando markups calculados no banco...');

      // Debounce para evitar salvamentos excessivos
      if (debounceRef.current) clearTimeout(debounceRef.current);

      debounceRef.current = setTimeout(() => {
        salvarMarkupsNoBanco(blocos);
      }, 300); // ✅ REDUZIDO: de 1000ms para 300ms
    }
  }, [calculatedMarkups, blocos, user?.id, salvarMarkupsNoBanco]);

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat(getBusinessRegion().locale, {
      style: 'currency',
      currency: getBusinessRegion().currency
    }).format(value);
  };

  const formatPercentage = (value: number) => {
    return value.toFixed(2);
  };

  const criarNovoBloco = async () => {
    if (checkingPlan) return;
    // Contar apenas blocos NORMAIS (sub-receita é liberada para todos os planos)
    const blocosNormais = blocos.filter(
      (b) => b.id !== 'subreceita-fixo' && !b.nome.toLowerCase().includes('sub')
    );

    setCheckingPlan(true);
    try {
      if (!await requestAccess('markups')) return;
    } finally { setCheckingPlan(false); }

    // 🎯 NOVO: Criação direta sem modal complexo
    const novoBloco: MarkupBlock = {
      id: Date.now().toString(),
      nome: `Markup ${blocosNormais.length + 1}`,
      gastoSobreFaturamento: 0,
      impostos: 0,
      taxasMeiosPagamento: 0,
      comissoesPlataformas: 0,
      outros: 0,
      valorEmReal: 0,
      lucroDesejado: 20,
      periodo: '12'
    };
    
    const novosBlocos = [...blocos, novoBloco];
    setBlocos(novosBlocos);
    salvarBlocos(novosBlocos);

    toast({
      title: "Bloco criado!",
      description: `O bloco "${novoBloco.nome}" foi criado com sucesso.`
    });
  };

  const removerBloco = async (id: string) => {
    if (!user?.id || id === 'subreceita-fixo' || blocoParaExcluir?.id !== id) return;
    if (isMarkupSaving.current) {
      toast({ title: 'Aguarde o salvamento', description: 'Tente confirmar a exclusão novamente em instantes.' });
      return;
    }

    const blocosOriginais = blocosRef.current;
    const bloco = blocosOriginais.find(b => b.id === id);
    if (!bloco) return;

    isMarkupSaving.current = true;
    setExcluindoBloco(true);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const novosBlocos = blocosOriginais.filter(b => b.id !== id);
    let configuracaoSalva = false;

    try {
      const { data: markup, error: lookupError } = await supabase
        .from('markups')
        .select('id, nome')
        .eq('user_id', user.id)
        .eq('nome', bloco.nome)
        .maybeSingle();
      if (lookupError) throw lookupError;

      // Persiste a escolha confirmada antes de excluir. A FK das receitas usa
      // ON DELETE SET NULL, de modo que a exclusão e a desvinculação são atômicas.
      await saveConfiguration('markups_blocos', novosBlocos);
      configuracaoSalva = true;
      if (markup) {
        const { data: removidos, error: deleteError } = await supabase
          .from('markups')
          .delete()
          .eq('user_id', user.id)
          .eq('id', markup.id)
          .select('id');
        if (deleteError || removidos?.length !== 1) throw deleteError ?? new Error('Markup não encontrado para exclusão.');
      }

      setBlocos(novosBlocos);
      setCalculatedMarkups(prev => {
        const novos = new Map(prev);
        novos.delete(id);
        return novos;
      });
      setBlocoParaExcluir(null);
      toast({ title: 'Markup excluído', description: 'As receitas vinculadas permaneceram cadastradas, sem este markup.' });
    } catch {
      let rollbackFalhou = false;
      if (configuracaoSalva) {
        try { await saveConfiguration('markups_blocos', blocosOriginais); }
        catch { rollbackFalhou = true; }
      }
      toast({
        title: 'Não foi possível concluir a exclusão',
        description: rollbackFalhou ? 'Não foi possível verificar a restauração da configuração. Atualize a página antes de continuar.' : 'O bloco foi mantido na lista. Tente novamente.',
        variant: 'destructive',
      });
    } finally {
      isMarkupSaving.current = false;
      setExcluindoBloco(false);
    }
  };

  const iniciarEdicaoNome = (bloco: MarkupBlock) => {
    if (bloco.id === 'subreceita-fixo') return;
    setBlocoEditandoNome(bloco);
    setNomeTemp(bloco.nome);
    setModalEdicaoNome(true);
  };

  const salvarNome = async () => {
    if (!user?.id || !blocoEditandoNome || blocoEditandoNome.id === 'subreceita-fixo') return;
    if (isMarkupSaving.current) {
      toast({ title: 'Aguarde o salvamento', description: 'Tente salvar o nome novamente em instantes.' });
      return;
    }

    const nome = nomeTemp.trim();
    const originais = blocosRef.current;
    const bloco = originais.find(b => b.id === blocoEditandoNome.id);
    if (!bloco) return;
    if (!nome || originais.some(b => b.id !== bloco.id && b.nome.toLowerCase() === nome.toLowerCase())) {
      toast({ title: 'Nome inválido', description: 'Informe um nome não utilizado por outro bloco.', variant: 'destructive' });
      return;
    }
    if (nome === bloco.nome) {
      cancelarEdicaoNome();
      return;
    }

    isMarkupSaving.current = true;
    setSalvandoNome(true);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const novosBlocos = originais.map(b => b.id === bloco.id ? { ...b, nome } : b);
    let configuracaoSalva = false;
    try {
      const { data: markup, error: lookupError } = await supabase.from('markups').select('id, nome')
        .eq('user_id', user.id).eq('nome', bloco.nome).maybeSingle();
      if (lookupError) throw lookupError;

      await saveConfiguration('markups_blocos', novosBlocos);
      configuracaoSalva = true;
      // Alterar o nome no registro existente preserva o UUID e os vínculos.
      if (markup) {
        const { data: atualizados, error: updateError } = await supabase.from('markups').update({ nome })
          .eq('user_id', user.id).eq('id', markup.id).select('id');
        if (updateError || atualizados?.length !== 1) throw updateError ?? new Error('Markup não encontrado para renomear.');
      }

      setBlocos(novosBlocos);
      cancelarEdicaoNome();
    } catch {
      let rollbackFalhou = false;
      if (configuracaoSalva) {
        try { await saveConfiguration('markups_blocos', originais); }
        catch { rollbackFalhou = true; }
      }
      toast({
        title: 'Não foi possível salvar o nome',
        description: rollbackFalhou ? 'Atualize a página para conferir a configuração antes de continuar.' : 'O nome anterior foi mantido. Tente novamente.',
        variant: 'destructive',
      });
    } finally {
      isMarkupSaving.current = false;
      setSalvandoNome(false);
    }
  };

  const cancelarEdicaoNome = () => {
    setModalEdicaoNome(false);
    setBlocoEditandoNome(null);
    setNomeTemp('');
  };

  const calcularTotalCustosPercentuais = (calculated?: CalculatedMarkup) =>
    sumMarkupPercentages(
      calculated?.gastoSobreFaturamento,
      calculated?.impostos,
      calculated?.taxasMeiosPagamento,
      calculated?.comissoesPlataformas,
      calculated?.outros,
    );

  const atualizarBloco = <K extends keyof MarkupBlock>(id: string, campo: K, valor: MarkupBlock[K]) => {
    if (id === 'subreceita-fixo') return;
    if (campo === 'lucroDesejado') {
      const calculated = calculatedMarkups.get(id);
      const totalCustos = calcularTotalCustosPercentuais(calculated);
      const totalComNovoLucro = sumMarkupPercentages(totalCustos, Number(valor));

      if (!isValidMarkupPercentageTotal(totalComNovoLucro)) {
        toast({
          title: 'Configuração inválida',
          description: `Custos + encargos + lucro chegariam a ${formatPercentage(totalComNovoLucro)}%. O total precisa ficar abaixo de 100%.`,
          variant: 'destructive',
        });
        return;
      }
    }

    const novosBlocos = blocos.map(bloco => 
      bloco.id === id ? { ...bloco, [campo]: valor } : bloco
    );
    setBlocos(novosBlocos);
    salvarBlocos(novosBlocos);
    
    // Se mudou o período, recalcular os markups imediatamente
    if (campo === 'periodo') {
      console.log(`🔄 Período alterado para bloco ${id}, recalculando markups...`);
      setTimeout(() => {
        carregarConfiguracoesSalvas();
      }, 100);
    }
  };

  const calcularMarkupIdealParaExibicao = (bloco: MarkupBlock, calculated: CalculatedMarkup) => {
    const totalPercentuais = sumMarkupPercentages(
      calcularTotalCustosPercentuais(calculated),
      bloco.lucroDesejado,
    );
    return calculateMarkupMultiplier(totalPercentuais);
  };

  const renderMarkupGrid = (bloco: MarkupBlock, calculated: CalculatedMarkup | undefined, hasCalculated: boolean) => {
    const items = [
      { label: localizeText("Gasto sobre faturamento"), value: hasCalculated ? formatPercentage(calculated!.gastoSobreFaturamento) : '0', suffix: '%' },
      { label: 'Impostos', value: hasCalculated ? formatPercentage(calculated!.impostos) : '0', suffix: '%' },
      { label: 'Taxas meios pgto.', value: hasCalculated ? formatPercentage(calculated!.taxasMeiosPagamento) : '0', suffix: '%' },
      { label: 'Comissões / plataformas', value: hasCalculated ? formatPercentage(calculated!.comissoesPlataformas) : '0', suffix: '%' },
      { label: 'Outros', value: hasCalculated ? formatPercentage(calculated!.outros) : '0', suffix: '%' },
      { label: `Valor fixo (${currencySymbol()})`, value: hasCalculated ? formatCurrency(calculated!.valorEmReal) : formatCurrency(0), suffix: '' },
    ];

    return (
      <div className="grid grid-cols-2 gap-x-3 gap-y-4 rounded-xl border border-border/70 bg-muted/25 p-3 sm:grid-cols-3 xl:grid-cols-6">
        {items.map((item, i) => (
          <div key={i} className="min-w-0 space-y-1">
            <p className="min-h-[2rem] text-xs font-medium leading-tight text-muted-foreground">{item.label}</p>
            <p className="break-words text-base font-semibold font-display tabular-nums text-foreground">
              {item.value}{item.suffix && <span className="text-xs ml-0.5">{item.suffix}</span>}
            </p>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="sr-only">Configuração de Markups</h1>
        <p className="text-sm text-muted-foreground tabular-nums">
          {blocos.filter(b => b.id !== 'subreceita-fixo').length}/{planInfo.limits.markups === -1 ? '∞' : planInfo.limits.markups} blocos de markup
        </p>
        <Button 
          onClick={criarNovoBloco}
          disabled={checkingPlan}
          aria-busy={checkingPlan}
          size="sm"
          className="h-10 w-full gap-1.5 rounded-xl sm:h-9 sm:w-auto"
        >
          {checkingPlan ? <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Plus className="h-3.5 w-3.5" aria-hidden="true" />}
          {checkingPlan ? 'Conferindo plano…' : 'Novo Bloco'}
        </Button>
      </div>

      <div className="grid grid-cols-1 items-stretch gap-3">
      {/* Bloco Subreceita */}
      {(() => {
        const blocoSub = blocos.find(b => b.id === 'subreceita-fixo');
        if (!blocoSub) return null;
        
        const calculated = calculatedMarkups.get('subreceita-fixo');
        const markupIdealSubreceita = calculated 
          ? (calcularMarkupIdealParaExibicao(blocoSub, calculated) ?? 1)
          : 1;
        
        return (
          <Card role="region" aria-label="Subreceita" className="flex min-w-0 flex-col overflow-hidden rounded-2xl border-border/80 bg-card shadow-sm">
            <CardHeader className="space-y-3 p-4 pb-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10">
                    <Calculator className="h-4 w-4 text-primary" aria-hidden="true" />
                  </div>
                  <div>
                    <CardTitle className="text-base font-display">Subreceita</CardTitle>
                    <p className="text-xs text-muted-foreground">Bloco fixo para subprodutos</p>
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col gap-3 p-4 pt-0">
              {renderMarkupGrid(blocoSub, calculated, !!calculated)}
              
              {/* Lucro + Markup ideal */}
              <div className="mt-auto flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/15 bg-primary/5 px-3 py-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-medium text-muted-foreground">Lucro desejado</p>
                  <p className="text-lg font-semibold font-display tabular-nums text-foreground">{blocoSub.lucroDesejado}%</p>
                </div>
                <div className="text-right space-y-0.5">
                  <p className="text-xs font-medium text-muted-foreground">Markup Ideal</p>
                  <p className="text-2xl font-bold font-display tabular-nums text-primary">
                    {formatNumber(markupIdealSubreceita, 4)}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        );
      })()}

      {/* Blocos do usuário */}
      {blocos.filter(b => b.id !== 'subreceita-fixo').map((bloco, index) => {
        const calculated = calculatedMarkups.get(bloco.id);
        const hasCalculated = calculated !== undefined;
        const totalCustosPercentuais = calcularTotalCustosPercentuais(calculated);
        const totalPercentuais = sumMarkupPercentages(totalCustosPercentuais, bloco.lucroDesejado);
        const blocoInvalido = hasCalculated && !isValidMarkupPercentageTotal(totalPercentuais);
        const markupIdeal = hasCalculated ? calcularMarkupIdealParaExibicao(bloco, calculated) : 1;
        const lucroMaximo = maxAllowedProfitPercentage(totalCustosPercentuais);
        const faturamentoMedio = calcularValorPeriodoBloco(bloco.periodo);
        const cmvMaximo = hasCalculated && !blocoInvalido && faturamentoMedio > 0
          ? MARKUP_PERCENTAGE_LIMIT - totalPercentuais
          : null;
        const temTaxaFixa = (calculated?.valorEmReal ?? 0) > 0;
        
        return (
          <Card key={bloco.id} role="region" aria-label={bloco.nome} className="flex min-w-0 flex-col overflow-hidden rounded-2xl border-border/80 bg-card shadow-sm animate-slide-up" style={{ animationDelay: `${index * 100}ms` }}>
            <CardHeader className="p-4 pb-3">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 xl:grid-cols-[minmax(0,1fr)_auto_auto_auto] xl:gap-x-5">
                <div className="col-start-1 row-start-1 flex min-w-0 items-center gap-2">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10">
                    <Calculator className="h-4 w-4 text-primary" aria-hidden="true" />
                  </div>
                  <CardTitle className="min-w-0 break-words text-base font-display capitalize">{bloco.nome}</CardTitle>
                </div>
                <div className="col-start-2 row-start-1 flex shrink-0 items-center justify-end gap-1 xl:col-start-4">
                  <Button 
                    size="sm" 
                    variant="ghost" 
                    onClick={() => iniciarEdicaoNome(bloco)}
                    className="h-9 w-9 rounded-lg p-0 text-muted-foreground hover:text-primary"
                    aria-label={`Editar nome de ${bloco.nome}`} title="Editar nome"
                  >
                    <Edit2 className="h-3 w-3" />
                  </Button>
                  <Button 
                    size="sm" 
                    variant="ghost"
                    onClick={() => abrirConfiguracaoCompleta(bloco.id)}
                    className="h-9 w-9 rounded-lg p-0 text-muted-foreground hover:text-primary"
                    aria-label="Configurar" title="Configurar"
                  >
                    <Settings className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button 
                    size="sm" 
                    variant="ghost" 
                    onClick={() => setBlocoParaExcluir(bloco)}
                    className="h-9 w-9 rounded-lg p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                    aria-label={`Excluir ${bloco.nome}`} title="Excluir"
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>

                <div className="col-start-1 row-start-2 flex min-w-0 flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2 xl:col-start-2 xl:row-start-1">
                  <Label className="text-xs font-medium text-muted-foreground whitespace-nowrap" htmlFor={`periodo-${bloco.id}`}>Período:</Label>
                  <Select value={bloco.periodo} onValueChange={(value) => atualizarBloco(bloco.id, 'periodo', value)}>
                    <SelectTrigger id={`periodo-${bloco.id}`} className="h-9 w-full max-w-[180px] min-w-0 rounded-lg text-xs sm:w-[180px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">Último mês</SelectItem>
                      <SelectItem value="3">Últimos 3 meses</SelectItem>
                      <SelectItem value="6">Últimos 6 meses</SelectItem>
                      <SelectItem value="12">Últimos 12 meses</SelectItem>
                      <SelectItem value="todos">Todos</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="col-start-2 row-start-2 text-right xl:col-start-3 xl:row-start-1">
                  <p className="text-xs text-muted-foreground">{localizeText("Média de faturamento")}</p>
                  <p className="text-sm font-semibold font-display tabular-nums text-foreground">
                    {formatCurrency(faturamentoMedio)}
                  </p>
                </div>
              </div>
            </CardHeader>

            <CardContent className="flex flex-1 flex-col gap-3 p-4 pt-0">
              {renderMarkupGrid(bloco, calculated, hasCalculated)}
              
              {/* Lucro, CMV e markup */}
              <div className="mt-auto flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/15 bg-primary/5 px-3 py-3">
                <div className="space-y-0.5">
                  <Label htmlFor={`lucro-${bloco.id}`} className="flex cursor-text items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    Lucro desejado
                    <Edit2 className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                  </Label>
                  <div className="w-[7.5rem] max-w-full">
                    <NumericInputPtBr
                      tipo="percentual"
                      min={0}
                      max={lucroMaximo}
                      value={bloco.lucroDesejado}
                      onChange={(valor) => atualizarBloco(bloco.id, 'lucroDesejado', valor)}
                      id={`lucro-${bloco.id}`}
                      data-field-control={undefined}
                      className="h-8 rounded-none border-0 bg-transparent p-0 text-2xl font-bold font-display tabular-nums text-primary shadow-none outline-none placeholder:text-primary hover:underline focus:underline decoration-primary/40 underline-offset-4 md:text-2xl"
                    />
                  </div>
                </div>
                <div className="min-w-0 space-y-0.5" role="group" aria-label="CMV máximo">
                  <div className="flex items-center gap-1.5">
                    <p className="text-xs font-medium text-muted-foreground">CMV máximo</p>
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button type="button" className="rounded text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Como calcular o CMV máximo">
                            <Info className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-xs">
                          <p>100% menos despesas sobre faturamento, encargos percentuais e lucro desejado. Se houver taxa fixa, desconte também sua participação no preço de venda.</p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                  <p className="text-2xl font-bold font-display tabular-nums text-primary" aria-live="polite">
                    {cmvMaximo === null ? '—' : `${formatNumber(cmvMaximo, 2)}%`}
                  </p>
                  {cmvMaximo === null && !blocoInvalido && hasCalculated && faturamentoMedio <= 0 && (
                    <p className="text-xs text-muted-foreground">Sem faturamento de referência</p>
                  )}
                  {cmvMaximo !== null && temTaxaFixa && (
                    <p className="text-xs text-muted-foreground">Antes da taxa fixa</p>
                  )}
                </div>
                <div className="text-right space-y-0.5">
                  <div className="flex items-center gap-1.5 justify-end">
                    <p className="text-xs font-medium text-muted-foreground">Markup Ideal</p>
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Info className="h-3 w-3 text-muted-foreground cursor-help" />
                        </TooltipTrigger>
                        <TooltipContent>
                          <p>Markup = 100 / (100 - % total)</p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                  <p className={`text-2xl font-bold font-display tabular-nums ${blocoInvalido ? "text-destructive" : "text-primary"}`}>
                    {blocoInvalido ? 'Inválido' : (hasCalculated && markupIdeal !== null ? formatNumber(markupIdeal, 4) : '1,0000')}
                  </p>
                </div>
              </div>

              {blocoInvalido && (
                <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-semibold">Este bloco soma {formatPercentage(totalPercentuais)}%.</p>
                    <p className="text-xs leading-relaxed">
                      Reduza custos, encargos ou lucro desejado. A soma precisa ficar abaixo de 100% para existir um preço válido.
                    </p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}

      </div>

      <AlertDialog open={!!blocoParaExcluir} onOpenChange={open => { if (!open && !excluindoBloco) setBlocoParaExcluir(null); }}>
        <AlertDialogContent className="max-w-md rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir {blocoParaExcluir?.nome}?</AlertDialogTitle>
            <AlertDialogDescription>
              Este bloco será excluído. Todas as receitas vinculadas a ele perderão o markup selecionado, mas não serão apagadas. Esta ação não pode ser desfeita pela tela.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:space-x-0">
            <AlertDialogCancel disabled={excluindoBloco}>Cancelar</AlertDialogCancel>
            <Button variant="destructive" disabled={excluindoBloco} aria-busy={excluindoBloco} onClick={() => { if (blocoParaExcluir) void removerBloco(blocoParaExcluir.id); }}>
              {excluindoBloco ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />Excluindo…</> : 'Excluir markup'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Modal de edição de nome */}
      <Dialog open={modalEdicaoNome} onOpenChange={open => { if (!salvandoNome) setModalEdicaoNome(open); }}>
        <DialogContent className="max-w-[425px] gap-0 overflow-hidden rounded-2xl p-0 sm:p-0">
          <DialogHeader className="border-b border-border/80 px-5 py-4 pr-12 text-left">
            <DialogTitle className="font-display">Editar Nome do Bloco</DialogTitle>
            <DialogDescription className="sr-only">Altere o nome do bloco de markup.</DialogDescription>
          </DialogHeader>
          <div className="px-5 py-4">
            <div className="space-y-2">
              <Label htmlFor="nome">Nome do bloco</Label>
              <Input
                id="nome"
                value={nomeTemp}
                onChange={(e) => setNomeTemp(e.target.value)}
                placeholder="Digite o nome do bloco"
                disabled={salvandoNome}
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') salvarNome();
                  if (e.key === 'Escape') cancelarEdicaoNome();
                }}
              />
            </div>
          </div>
          <DialogFooter className="flex-row gap-2 border-t border-border/80 bg-muted/20 px-5 py-3 sm:space-x-0">
            <Button variant="outline" onClick={cancelarEdicaoNome} disabled={salvandoNome} className="rounded-xl">
              <X className="h-4 w-4 mr-2" />
              Cancelar
            </Button>
            <Button onClick={salvarNome} disabled={salvandoNome} aria-busy={salvandoNome} className="rounded-xl">
              <Check className="h-4 w-4 mr-2" />{localizeText("Salvar")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de configuração de custos */}
      <CustosModal
        open={modalConfiguracaoAberto}
        onOpenChange={setModalConfiguracaoAberto}
        markupBlock={blocoConfigurandoId ? blocos.find(b => b.id === blocoConfigurandoId) : undefined}
        onMarkupUpdate={(dados) => {
          if (!blocoConfigurandoId || blocoConfigurandoId === 'subreceita-fixo') return;
          setCalculatedMarkups((prev) => {
            const novo = new Map(prev);
            const anterior = novo.get(blocoConfigurandoId);
            const atualizado: CalculatedMarkup = {
              gastoSobreFaturamento: Number(dados.gastoSobreFaturamento ?? anterior?.gastoSobreFaturamento ?? 0),
              impostos: Number(dados.impostos ?? anterior?.impostos ?? 0),
              taxasMeiosPagamento: Number(dados.taxasMeiosPagamento ?? anterior?.taxasMeiosPagamento ?? 0),
              comissoesPlataformas: Number(dados.comissoesPlataformas ?? anterior?.comissoesPlataformas ?? 0),
              outros: Number(dados.outros ?? anterior?.outros ?? 0),
              valorEmReal: Number(dados.valorEmReal ?? anterior?.valorEmReal ?? 0),
            };
            novo.set(blocoConfigurandoId, atualizado);
            return novo;
          });
        }}
      />

    </div>
  );
}
