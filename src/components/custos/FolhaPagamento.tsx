import type { ProvisoesSeparadas } from '@/types/folhaPagamento';
import { useCallback } from 'react';
import { localizeText } from '@/i18n/localizeText';
import { useTranslation as usePortugalTranslation } from 'react-i18next';
import { getBusinessRegion, formatMoney } from '@/lib/business-region';
import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { NumericInputPtBr } from '@/components/ui/numeric-input-ptbr';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Edit, Trash2, User, Users, Copy } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { calcularCustoTotalFuncionario, calcularCustoHoraFuncionario, calcularRubrica, validarProvisoes } from '@/lib/folhaPagamentoUtils';

interface Funcionario extends ProvisoesSeparadas {
  id: string;
  nome: string;
  cargo?: string;
  tipo_mao_obra: string;
  salario_base: number;
  adicional: number;
  desconto: number;
  fgts_percent: number;
  fgts_valor: number;
  inss_percent: number;
  inss_valor: number;
  rat_percent: number;
  rat_valor: number;
  ferias_percent: number;
  ferias_valor: number;
  vale_transporte_percent: number;
  vale_transporte_valor: number;
  vale_alimentacao_percent: number;
  vale_alimentacao_valor: number;
  vale_refeicao_percent: number;
  vale_refeicao_valor: number;
  plano_saude_percent: number;
  plano_saude_valor: number;
  outros_percent: number;
  outros_valor: number;
  horas_por_dia?: number;
  dias_por_semana?: number;
  semanas_por_mes?: number;
  horas_totais_mes?: number;
  custo_por_hora?: number;
  ativo: boolean;
  created_at: string;
}

export function FolhaPagamento() {
  const { user } = useAuth();
  // Cada conta tem seu próprio formulário e lista, inclusive durante trocas de sessão.
  return <FolhaPagamentoConta key={user?.id || 'anon'} />;
}

function FolhaPagamentoConta() {
  usePortugalTranslation();
  const [funcionarios, setFuncionarios] = useState<Funcionario[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingFuncionario, setEditingFuncionario] = useState<Funcionario | null>(null);
  const [provisoesEditadas, setProvisoesEditadas] = useState({ ferias: false, decimo_terceiro: false });
  const [formData, setFormData] = useState({
    nome: '',
    cargo: '',
    tipo_mao_obra: 'direta',
    salario_base: '',
    adicional: '',
    desconto: '',
    fgts_percent: '0,00',
    fgts_valor: '',
    inss_percent: '0,00',
    inss_valor: '',
    rat_percent: '0,00',
    rat_valor: '',
    ferias_percent: '0,00',
    ferias_valor: '',
    decimo_terceiro_percent: '0,00',
    decimo_terceiro_valor: '',
    vale_transporte_percent: '0,00',
    vale_transporte_valor: '',
    vale_alimentacao_percent: '0,00',
    vale_alimentacao_valor: '',
    vale_refeicao_percent: '0,00',
    vale_refeicao_valor: '',
    plano_saude_percent: '0,00',
    plano_saude_valor: '',
    outros_percent: '0,00',
    outros_valor: '',
    horas_por_dia: '8',
    dias_por_semana: '5',
    semanas_por_mes: '4,33'
  });
  
  // Rastrear qual campo foi editado por último (para recalcular quando salário base mudar)
  const [lastEditedFields, setLastEditedFields] = useState<Record<string, 'percent' | 'valor'>>({
    fgts: 'percent',
    inss: 'percent',
    rat: 'percent',
    ferias: 'percent',
    decimo_terceiro: 'percent',
    vale_transporte: 'percent',
    vale_alimentacao: 'percent',
    vale_refeicao: 'percent',
    plano_saude: 'percent',
    outros: 'percent'
  });
  
  const { user } = useAuth();
  const { toast } = useToast();

  const loadFuncionarios = useCallback(async () => {
    if (!user) return;

    try {
      const { data, error } = await supabase
        .from('folha_pagamento')
        .select('*')
        .eq('user_id', user.id)
        .order('nome');

      if (error) throw error;
      setFuncionarios(data || []);
    } catch (error) {
      console.error('Erro ao carregar folha de pagamento:', error);
      toast({
        title: "Erro ao carregar folha",
        description: "Tente novamente mais tarde",
        variant: "destructive"
      });
    }
  }, [toast, user]);

  useEffect(() => {
    loadFuncionarios();
  }, [loadFuncionarios, user]);

  const handleSave = async () => {
    if (!user || !formData.nome || !formData.cargo || !formData.salario_base) {
      toast({
        title: "Campos obrigatórios",
        description: "Preencha nome, cargo e salário base",
        variant: "destructive"
      });
      return;
    }

    try {
      const funcionarioData = {
        user_id: user.id,
        nome: formData.nome,
        cargo: formData.cargo,
        tipo_mao_obra: formData.tipo_mao_obra,
        salario_base: parseCurrencyValue(formData.salario_base),
        adicional: formData.adicional ? parseFloat(formData.adicional) : 0,
        desconto: formData.desconto ? parseFloat(formData.desconto) : 0,
        fgts_percent: parsePercentValue(formData.fgts_percent),
        fgts_valor: parseCurrencyValue(formData.fgts_valor),
        inss_percent: parsePercentValue(formData.inss_percent),
        inss_valor: parseCurrencyValue(formData.inss_valor),
        rat_percent: parsePercentValue(formData.rat_percent),
        rat_valor: parseCurrencyValue(formData.rat_valor),
        ferias_percent: editingFuncionario && !provisoesEditadas.ferias
          ? editingFuncionario.ferias_percent : parsePercentValue(formData.ferias_percent),
        ferias_valor: editingFuncionario && !provisoesEditadas.ferias
          ? editingFuncionario.ferias_valor : parseCurrencyValue(formData.ferias_valor),
        decimo_terceiro_percent: editingFuncionario && !provisoesEditadas.decimo_terceiro
          ? editingFuncionario.decimo_terceiro_percent ?? 0 : parsePercentValue(formData.decimo_terceiro_percent),
        decimo_terceiro_valor: editingFuncionario && !provisoesEditadas.decimo_terceiro
          ? editingFuncionario.decimo_terceiro_valor ?? 0 : parseCurrencyValue(formData.decimo_terceiro_valor),
        vale_transporte_percent: parsePercentValue(formData.vale_transporte_percent),
        vale_transporte_valor: parseCurrencyValue(formData.vale_transporte_valor),
        vale_alimentacao_percent: parsePercentValue(formData.vale_alimentacao_percent),
        vale_alimentacao_valor: parseCurrencyValue(formData.vale_alimentacao_valor),
        vale_refeicao_percent: parsePercentValue(formData.vale_refeicao_percent),
        vale_refeicao_valor: parseCurrencyValue(formData.vale_refeicao_valor),
        plano_saude_percent: parsePercentValue(formData.plano_saude_percent),
        plano_saude_valor: parseCurrencyValue(formData.plano_saude_valor),
        outros_percent: parsePercentValue(formData.outros_percent),
        outros_valor: parseCurrencyValue(formData.outros_valor),
        horas_por_dia: parseFloat(formData.horas_por_dia.replace(',', '.')),
        dias_por_semana: parseFloat(formData.dias_por_semana.replace(',', '.')),
        semanas_por_mes: parseFloat(formData.semanas_por_mes.replace(',', '.')),
        horas_totais_mes: parseFloat(formData.horas_por_dia.replace(',', '.')) * parseFloat(formData.dias_por_semana.replace(',', '.')) * parseFloat(formData.semanas_por_mes.replace(',', '.')),
        custo_por_hora: calculateCustoPorHora(),
        ativo: true
      };

      if (!validarProvisoes(funcionarioData) ||
        ['ferias_percent', 'ferias_valor', 'decimo_terceiro_percent', 'decimo_terceiro_valor']
          .some(key => !/^(?:\d{1,3}(?:\.\d{3})*|\d+)?(?:,\d+)?$/.test(formData[key as keyof typeof formData]))) {
        toast({ title: 'Provisões inválidas', description: 'Informe férias e 13º com números não negativos.', variant: 'destructive' });
        return;
      }

      if (editingFuncionario) {
        const { error } = await supabase
          .from('folha_pagamento')
          .update(funcionarioData)
          .eq('id', editingFuncionario.id)
          .eq('user_id', user.id);

        if (error) throw error;

        toast({
          title: "Funcionário atualizado",
          description: "Dados atualizados com sucesso"
        });
      } else {
        const { error } = await supabase
          .from('folha_pagamento')
          .insert(funcionarioData);

        if (error) throw error;

        toast({
          title: "Funcionário adicionado",
          description: "Funcionário adicionado à folha com sucesso"
        });
      }

      setIsModalOpen(false);
      setEditingFuncionario(null);
      resetFormData();
      loadFuncionarios();
    } catch (error) {
      console.error('Erro ao salvar funcionário:', error);
      toast({
        title: localizeText("Erro ao salvar"),
        description: "Tente novamente mais tarde",
        variant: "destructive"
      });
    }
  };

  // Função para formatar valores monetários para exibição (sem símbolo R$)
  const formatCurrencyDisplay = (value: number) => {
    return new Intl.NumberFormat(getBusinessRegion().locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(value);
  };

  const parseInputValue = (value: string) => {
    if (!value || value === '') return 0;
    // Remove formatação brasileira (pontos e transforma vírgula em ponto)
    const cleanValue = value.replace(/\./g, '').replace(',', '.');
    const parsed = parseFloat(cleanValue);
    return isNaN(parsed) ? 0 : Math.max(0, parsed);
  };

  const formatBrazilianNumber = (value: number | string) => {
    const numValue = typeof value === 'string' ? parseFloat(value.replace(',', '.')) : value;
    if (isNaN(numValue) || numValue === 0) return '0,00'; // Retornar '0,00' ao invés de string vazia
    return new Intl.NumberFormat(getBusinessRegion().locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(numValue);
  };

  // Função para formatar números decimais preservando casas decimais
  const formatDecimalNumber = (value: number | string) => {
    if (!value && value !== 0) return '';
    const numValue = typeof value === 'string' ? parseFloat(value.replace(',', '.')) : value;
    if (isNaN(numValue)) return '';
    return numValue.toString().replace('.', ',');
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // Desabilita setas para alterar valor
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
    }
  };

  const handleInputWheel = (e: React.WheelEvent<HTMLInputElement>) => {
    // Desabilita scroll para alterar valor
    e.preventDefault();
  };

  // Função para converter valor formatado para número
  const parseCurrencyValue = (value: string): number => {
    if (!value || value === '') return 0;
    // Remove pontos (separadores de milhar) e troca vírgula por ponto
    const cleanValue = value.replace(/\./g, '').replace(',', '.');
    const parsed = parseFloat(cleanValue);
    return isNaN(parsed) ? 0 : parsed;
  };

  // Função para formatar porcentagem simples (sem formatação de milhares)
  const formatPercentInput = (value: string) => {
    if (!value || value === '') return '';
    return value.toString();
  };

  // Função para converter porcentagem para número
  const parsePercentValue = (value: string): number => {
    if (!value || value === '') return 0;
    // Remove pontos (se houver) e troca vírgula por ponto
    const normalized = value.replace(/\./g, '').replace(',', '.');
    const number = parseFloat(normalized);
    return isNaN(number) ? 0 : Math.max(0, Math.min(999.99, number));
  };

  // Função para calcular valor baseado em lógica: se valor > 0, usa valor; senão usa %
  const calculateItemValue = (percentValue: string | number, valorValue: string | number, salarioBase: number): number => {
    // Se já é número, usa direto; se é string, faz parse
    const valor = typeof valorValue === 'number' ? valorValue : parseCurrencyValue(valorValue);
    const percent = typeof percentValue === 'number' ? percentValue : parsePercentValue(percentValue);
    
    if (valor > 0) {
      return valor; // Prioriza o valor em R$
    } else if (percent > 0) {
      return Math.round((salarioBase * percent / 100) * 100) / 100; // Usa %
    }
    return 0;
  };

  // Função para formatar valor como moeda para input
  const formatCurrencyInput = (value: number) => {
    return new Intl.NumberFormat(getBusinessRegion().locale, {
      style: 'decimal',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(value);
  };

  // Handler para mudança no salário base com formatação
  const handleSalarioBaseChange = (inputValue: string) => {
    setProvisoesEditadas({ ferias: true, decimo_terceiro: true });
    // Remove tudo que não é dígito
    const numericValue = inputValue.replace(/\D/g, '');
    
    // Converte para número dividindo por 100 (para ter centavos)
    const numberValue = parseInt(numericValue || '0') / 100;
    
    // Formata como moeda brasileira
    const formattedValue = formatCurrencyInput(numberValue);
    
    // Atualizar salário base
    const newFormData = { ...formData, salario_base: formattedValue };
    
    // Recalcular cada encargo baseado no lado que foi editado por último
    Object.keys(lastEditedFields).forEach((encargoKey) => {
      const wasPercent = lastEditedFields[encargoKey] === 'percent';
      const percentKey = `${encargoKey}_percent`;
      const valorKey = `${encargoKey}_valor`;
      
      if (wasPercent) {
        // Se última edição foi %, recalcula o R$
        const parsed = parsePercentValue(newFormData[percentKey as keyof typeof formData] as string);
        const calculatedValue = Math.round((numberValue * parsed / 100) * 100) / 100;
        newFormData[valorKey as keyof typeof formData] = calculatedValue > 0 ? formatCurrencyInput(calculatedValue) : '';
      } else {
        // Se última edição foi R$, recalcula a %
        const parsed = parseCurrencyValue(newFormData[valorKey as keyof typeof formData] as string);
        const provisao = encargoKey === 'ferias' || encargoKey === 'decimo_terceiro';
        const calculatedPercent = numberValue > 0 ? (provisao ? parsed / numberValue * 100 : Math.round((parsed / numberValue * 100) * 100) / 100) : 0;
        newFormData[percentKey as keyof typeof formData] = calculatedPercent > 0 ? calculatedPercent.toString().replace('.', ',') : '0,00';
      }
    });
    
    setFormData(newFormData);
  };

  // Calcular horas totais por mês
  const calculateHorasTotais = () => {
    const horasDia = parseFloat((formData.horas_por_dia || '0').replace(',', '.'));
    const diasSemana = parseFloat((formData.dias_por_semana || '0').replace(',', '.'));
    const semanasMes = parseFloat((formData.semanas_por_mes || '0').replace(',', '.'));
    return Math.round((horasDia * diasSemana * semanasMes) * 100) / 100;
  };

  // Calcular custo total do funcionário com base no formulário atual
  const calculateCustoTotalFormulario = () => {
    const salarioBase = parseCurrencyValue(formData.salario_base);
    const adicional = parseFloat(formData.adicional) || 0;
    const desconto = parseFloat(formData.desconto) || 0;
    
    const fgtsTotal = calculateItemValue(formData.fgts_percent, formData.fgts_valor, salarioBase);
    const inssTotal = calculateItemValue(formData.inss_percent, formData.inss_valor, salarioBase);
    const ratTotal = calculateItemValue(formData.rat_percent, formData.rat_valor, salarioBase);
    const feriasTotal = calcularRubrica(parsePercentValue(formData.ferias_percent), parseCurrencyValue(formData.ferias_valor), salarioBase);
    const decimoTerceiroTotal = calcularRubrica(parsePercentValue(formData.decimo_terceiro_percent), parseCurrencyValue(formData.decimo_terceiro_valor), salarioBase);
    const vtTotal = calculateItemValue(formData.vale_transporte_percent, formData.vale_transporte_valor, salarioBase);
    const vaTotal = calculateItemValue(formData.vale_alimentacao_percent, formData.vale_alimentacao_valor, salarioBase);
    const vrTotal = calculateItemValue(formData.vale_refeicao_percent, formData.vale_refeicao_valor, salarioBase);
    const planoTotal = calculateItemValue(formData.plano_saude_percent, formData.plano_saude_valor, salarioBase);
    const outrosTotal = calculateItemValue(formData.outros_percent, formData.outros_valor, salarioBase);
    
    return Math.round((salarioBase + adicional - desconto + fgtsTotal + inssTotal + ratTotal + feriasTotal + decimoTerceiroTotal + vtTotal + vaTotal + vrTotal + planoTotal + outrosTotal) * 100) / 100;
  };

  // Calcular custo por hora (baseado no custo total do funcionário)
  const calculateCustoPorHora = () => {
    const custoTotal = calculateCustoTotalFormulario();
    const horasTotais = calculateHorasTotais();
    
    return horasTotais > 0 ? Math.round((custoTotal / horasTotais) * 100) / 100 : 0;
  };

  // Handler para mudança em percentual
  const handlePercentChange = (key: string, value: string) => {
    const parsed = parsePercentValue(value);
    const salarioBase = parseCurrencyValue(formData.salario_base);
    const calculatedValue = Math.round((salarioBase * parsed / 100) * 100) / 100;
    
    const valorKey = key.replace('_percent', '_valor');
    const encargoKey = key.replace('_percent', '');
    if (encargoKey === 'ferias' || encargoKey === 'decimo_terceiro') {
      setProvisoesEditadas(current => ({ ...current, [encargoKey]: true }));
    }
    
    // Atualizar tracking
    setLastEditedFields({ ...lastEditedFields, [encargoKey]: 'percent' });
    
    setFormData({ 
      ...formData, 
      [key]: value,
      [valorKey]: calculatedValue > 0 ? formatCurrencyInput(calculatedValue) : ''
    });
  };

  // Handler para mudança em valor monetário
  const handleValueChange = (key: string, value: string) => {
    const parsed = parseCurrencyValue(value);
    const salarioBase = parseCurrencyValue(formData.salario_base);
    // Nas provisões separadas, não arredondar a taxa inversa evita perder centavos do valor digitado.
    const provisao = key === 'ferias_valor' || key === 'decimo_terceiro_valor';
    const calculatedPercent = salarioBase > 0 ? (provisao ? parsed / salarioBase * 100 : Math.round((parsed / salarioBase * 100) * 100) / 100) : 0;
    
    const percentKey = key.replace('_valor', '_percent');
    const encargoKey = key.replace('_valor', '');
    if (encargoKey === 'ferias' || encargoKey === 'decimo_terceiro') {
      setProvisoesEditadas(current => ({ ...current, [encargoKey]: true }));
    }
    
    // Atualizar tracking
    setLastEditedFields({ ...lastEditedFields, [encargoKey]: 'valor' });
    
    setFormData({ 
      ...formData, 
      [key]: value,
      [percentKey]: calculatedPercent > 0 ? calculatedPercent.toString().replace('.', ',') : '0,00'
    });
  };

  // Handler para campos de horas
  const handleHorasChange = (field: string, value: string) => {
    const parsed = parseInputValue(value);
    setFormData({ ...formData, [field]: parsed.toString() });
  };

  const resetFormData = () => {
    setProvisoesEditadas({ ferias: false, decimo_terceiro: false });
    setFormData({
      nome: '',
      cargo: '',
      tipo_mao_obra: 'direta',
      salario_base: '',
      adicional: '',
      desconto: '',
      fgts_percent: '0,00',
      fgts_valor: '',
      inss_percent: '0,00',
      inss_valor: '',
      rat_percent: '0,00',
      rat_valor: '',
      ferias_percent: '0,00',
      ferias_valor: '',
      decimo_terceiro_percent: '0,00',
      decimo_terceiro_valor: '',
      vale_transporte_percent: '0,00',
      vale_transporte_valor: '',
      vale_alimentacao_percent: '0,00',
      vale_alimentacao_valor: '',
      vale_refeicao_percent: '0,00',
      vale_refeicao_valor: '',
      plano_saude_percent: '0,00',
      plano_saude_valor: '',
      outros_percent: '0,00',
      outros_valor: '',
      horas_por_dia: '8',
      dias_por_semana: '5',
      semanas_por_mes: '4,33'
    });
    
    // Resetar tracking para 'percent' como padrão
    setLastEditedFields({
      fgts: 'percent',
      inss: 'percent',
      rat: 'percent',
      ferias: 'percent',
      decimo_terceiro: 'percent',
      vale_transporte: 'percent',
      vale_alimentacao: 'percent',
      vale_refeicao: 'percent',
      plano_saude: 'percent',
      outros: 'percent'
    });
  };

  const handleEdit = (funcionario: Funcionario) => {
    setProvisoesEditadas({ ferias: false, decimo_terceiro: false });
    setEditingFuncionario(funcionario);
    setFormData({
      nome: funcionario.nome,
      cargo: funcionario.cargo || '',
      tipo_mao_obra: funcionario.tipo_mao_obra,
      salario_base: formatCurrencyDisplay(funcionario.salario_base),
      adicional: funcionario.adicional.toString(),
      desconto: funcionario.desconto.toString(),
      fgts_percent: funcionario.fgts_percent.toString().replace('.', ','),
      fgts_valor: formatCurrencyDisplay(funcionario.fgts_valor),
      inss_percent: funcionario.inss_percent.toString().replace('.', ','),
      inss_valor: formatCurrencyDisplay(funcionario.inss_valor),
      rat_percent: funcionario.rat_percent.toString().replace('.', ','),
      rat_valor: formatCurrencyDisplay(funcionario.rat_valor),
      ferias_percent: (funcionario.ferias_percent || 0).toString().replace('.', ','),
      ferias_valor: formatCurrencyDisplay(calcularRubrica(funcionario.ferias_percent, funcionario.ferias_valor, funcionario.salario_base)),
      decimo_terceiro_percent: (funcionario.decimo_terceiro_percent || 0).toString().replace('.', ','),
      decimo_terceiro_valor: formatCurrencyDisplay(calcularRubrica(funcionario.decimo_terceiro_percent, funcionario.decimo_terceiro_valor, funcionario.salario_base)),
      vale_transporte_percent: funcionario.vale_transporte_percent.toString().replace('.', ','),
      vale_transporte_valor: formatCurrencyDisplay(funcionario.vale_transporte_valor),
      vale_alimentacao_percent: funcionario.vale_alimentacao_percent.toString().replace('.', ','),
      vale_alimentacao_valor: formatCurrencyDisplay(funcionario.vale_alimentacao_valor),
      vale_refeicao_percent: funcionario.vale_refeicao_percent.toString().replace('.', ','),
      vale_refeicao_valor: formatCurrencyDisplay(funcionario.vale_refeicao_valor),
      plano_saude_percent: funcionario.plano_saude_percent.toString().replace('.', ','),
      plano_saude_valor: formatCurrencyDisplay(funcionario.plano_saude_valor),
      outros_percent: funcionario.outros_percent.toString().replace('.', ','),
      outros_valor: formatCurrencyDisplay(funcionario.outros_valor),
      horas_por_dia: formatDecimalNumber(funcionario.horas_por_dia) || '8',
      dias_por_semana: formatDecimalNumber(funcionario.dias_por_semana) || '5',
      semanas_por_mes: formatDecimalNumber(funcionario.semanas_por_mes) || '4,33'
    });
    
    // Resetar tracking para 'percent' como padrão
    setLastEditedFields({
      fgts: 'percent',
      inss: 'percent',
      rat: 'percent',
      ferias: funcionario.ferias_percent > 0 ? 'percent' : 'valor',
      decimo_terceiro: (funcionario.decimo_terceiro_percent || 0) > 0 ? 'percent' : 'valor',
      vale_transporte: 'percent',
      vale_alimentacao: 'percent',
      vale_refeicao: 'percent',
      plano_saude: 'percent',
      outros: 'percent'
    });
    
    setIsModalOpen(true);
  };

  const handleDuplicate = (funcionario: Funcionario) => {
    setLastEditedFields(current => ({ ...current,
      ferias: funcionario.ferias_percent > 0 ? 'percent' : 'valor',
      decimo_terceiro: (funcionario.decimo_terceiro_percent || 0) > 0 ? 'percent' : 'valor' }));
    setProvisoesEditadas({ ferias: false, decimo_terceiro: false });
    setEditingFuncionario(null); // Novo funcionário, não está editando
    setFormData({
      nome: '', // Nome vazio para ser preenchido pelo usuário
      cargo: funcionario.cargo || '',
      tipo_mao_obra: funcionario.tipo_mao_obra,
      salario_base: formatCurrencyDisplay(funcionario.salario_base),
      adicional: funcionario.adicional.toString(),
      desconto: funcionario.desconto.toString(),
      fgts_percent: funcionario.fgts_percent.toString().replace('.', ','),
      fgts_valor: formatCurrencyDisplay(funcionario.fgts_valor),
      inss_percent: funcionario.inss_percent.toString().replace('.', ','),
      inss_valor: formatCurrencyDisplay(funcionario.inss_valor),
      rat_percent: funcionario.rat_percent.toString().replace('.', ','),
      rat_valor: formatCurrencyDisplay(funcionario.rat_valor),
      ferias_percent: (funcionario.ferias_percent || 0).toString().replace('.', ','),
      ferias_valor: formatCurrencyDisplay(calcularRubrica(funcionario.ferias_percent, funcionario.ferias_valor, funcionario.salario_base)),
      decimo_terceiro_percent: (funcionario.decimo_terceiro_percent || 0).toString().replace('.', ','),
      decimo_terceiro_valor: formatCurrencyDisplay(calcularRubrica(funcionario.decimo_terceiro_percent, funcionario.decimo_terceiro_valor, funcionario.salario_base)),
      vale_transporte_percent: funcionario.vale_transporte_percent.toString().replace('.', ','),
      vale_transporte_valor: formatCurrencyDisplay(funcionario.vale_transporte_valor),
      vale_alimentacao_percent: funcionario.vale_alimentacao_percent.toString().replace('.', ','),
      vale_alimentacao_valor: formatCurrencyDisplay(funcionario.vale_alimentacao_valor),
      vale_refeicao_percent: funcionario.vale_refeicao_percent.toString().replace('.', ','),
      vale_refeicao_valor: formatCurrencyDisplay(funcionario.vale_refeicao_valor),
      plano_saude_percent: funcionario.plano_saude_percent.toString().replace('.', ','),
      plano_saude_valor: formatCurrencyDisplay(funcionario.plano_saude_valor),
      outros_percent: funcionario.outros_percent.toString().replace('.', ','),
      outros_valor: formatCurrencyDisplay(funcionario.outros_valor),
      horas_por_dia: formatDecimalNumber(funcionario.horas_por_dia) || '8',
      dias_por_semana: formatDecimalNumber(funcionario.dias_por_semana) || '5',
      semanas_por_mes: formatDecimalNumber(funcionario.semanas_por_mes) || '4,33'
    });
    setIsModalOpen(true);
  };

  const handleDelete = async (id: string) => {
    if (!user) return;
    try {
      const { error } = await supabase
        .from('folha_pagamento')
        .delete()
        .eq('id', id)
        .eq('user_id', user.id);

      if (error) throw error;

      toast({
        title: "Funcionário removido",
        description: "Funcionário removido da folha com sucesso"
      });

      loadFuncionarios();
    } catch (error) {
      console.error('Erro ao remover funcionário:', error);
      toast({
        title: "Erro ao remover",
        description: "Tente novamente mais tarde",
        variant: "destructive"
      });
    }
  };

  const handleNewFuncionario = () => {
    setEditingFuncionario(null);
    resetFormData();
    setIsModalOpen(true);
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat(getBusinessRegion().locale, {
      style: 'currency',
      currency: getBusinessRegion().currency
    }).format(value);
  };

  const calculateSalarioLiquido = (funcionario: Funcionario) => {
    return funcionario.salario_base + funcionario.adicional - funcionario.desconto;
  };

  const calculateCustoTotal = (funcionario: Funcionario) => {
    // Fonte de verdade única: mesmo helper usado nos cálculos de Markup
    return calcularCustoTotalFuncionario(funcionario);
  };

  const getTotalFolha = () => {
    return funcionarios.reduce((total, funcionario) => total + calculateCustoTotal(funcionario), 0);
  };

  const calculateCustoPorHoraFuncionario = (funcionario: Funcionario) => {
    return calcularCustoHoraFuncionario(funcionario);
  };

  // Formatar custo por hora para exibição
  const formatCustoPorHora = (valor: number) => {
    if (calculateHorasTotais() <= 0) return "—";
    return formatCurrencyDisplay(valor);
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-bold font-display text-foreground">{localizeText("Folha de Pagamento")}</h1>
        <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
          <DialogTrigger asChild>
            <Button onClick={handleNewFuncionario} size="sm" className="h-10 w-full gap-2 rounded-xl sm:w-auto">
              <Plus className="h-4 w-4" />
              Novo Funcionário
            </Button>
          </DialogTrigger>
          <DialogContent className="flex max-h-[calc(100dvh-1rem)] max-w-5xl flex-col gap-0 overflow-hidden p-0 sm:max-h-[90dvh] sm:p-0">
            <DialogHeader className="shrink-0 border-b border-border px-5 py-5 pr-14 text-left sm:px-6 sm:pr-16">
              <DialogTitle className="font-display">
                {editingFuncionario ? 'Editar Funcionário' : 'Novo Funcionário'}
              </DialogTitle>
              <DialogDescription className="sr-only">Edite os dados e encargos do funcionário.</DialogDescription>
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
              <div className="grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
                <div className="min-w-0 space-y-5">
                  <section className="space-y-4 rounded-xl border border-border bg-card p-4">
                    <h3 className="text-sm font-semibold font-display text-foreground">Dados do funcionário</h3>
                    <div className="space-y-1.5">
                      <Label htmlFor="nome" className="text-xs">Nome *</Label>
                      <Input id="nome" value={formData.nome} onChange={(e) => setFormData({ ...formData, nome: e.target.value })} placeholder="Ex: João Silva" />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="cargo" className="text-xs">Cargo *</Label>
                      <Input id="cargo" value={formData.cargo} onChange={(e) => setFormData({ ...formData, cargo: e.target.value })} placeholder="Ex: Vendedor, Gerente..." />
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="tipo_mao_obra" className="text-xs">Tipo de Mão de Obra *</Label>
                        <Select value={formData.tipo_mao_obra} onValueChange={(value) => setFormData({ ...formData, tipo_mao_obra: value })}>
                          <SelectTrigger id="tipo_mao_obra"><SelectValue placeholder="Selecione o tipo" /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="direta">Direta</SelectItem>
                            <SelectItem value="indireta">Indireta</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="salario_base" className="text-xs">Salário Bruto *</Label>
                        <NumericInputPtBr id="salario_base" tipo="valor" min={0} value={parseCurrencyValue(formData.salario_base)} onChange={(value) => handleSalarioBaseChange(formatCurrencyInput(value))} />
                      </div>
                    </div>
                  </section>
                  <section className="space-y-4 rounded-xl border border-border bg-card p-4">
                    <h3 className="text-sm font-semibold font-display text-foreground">Calculadora de Horas</h3>
                    <div className="grid grid-cols-3 gap-2 sm:gap-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="horas_por_dia" className="text-xs leading-tight">Horas por Dia</Label>
                        <Input id="horas_por_dia" type="text" key={`horas-${formData.horas_por_dia}`} defaultValue={formatDecimalNumber(formData.horas_por_dia)} onBlur={(e) => { const parsed = parseInputValue(e.target.value); handleHorasChange('horas_por_dia', e.target.value); e.target.value = formatDecimalNumber(parsed); }} placeholder="8" autoComplete="off" />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="dias_por_semana" className="text-xs leading-tight">Dias por Semana</Label>
                        <Input id="dias_por_semana" type="text" key={`dias-${formData.dias_por_semana}`} defaultValue={formatDecimalNumber(formData.dias_por_semana)} onBlur={(e) => { const parsed = parseInputValue(e.target.value); handleHorasChange('dias_por_semana', e.target.value); e.target.value = formatDecimalNumber(parsed); }} placeholder="5" autoComplete="off" />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="semanas_por_mes" className="text-xs leading-tight">Semanas por Mês</Label>
                        <Input id="semanas_por_mes" type="text" key={`semanas-${formData.semanas_por_mes}`} defaultValue={formatDecimalNumber(formData.semanas_por_mes)} onBlur={(e) => { const parsed = parseInputValue(e.target.value); handleHorasChange('semanas_por_mes', e.target.value); e.target.value = formatDecimalNumber(parsed); }} placeholder="4,33" autoComplete="off" />
                      </div>
                    </div>
                  </section>
                </div>
                <section className="min-w-0 self-start overflow-hidden rounded-xl border border-border bg-card">
                  <h3 className="border-b border-border px-4 py-3 text-sm font-semibold font-display text-foreground">Encargos sobre o Salário</h3>
                  <div className="grid grid-cols-[minmax(0,1fr)_72px_minmax(0,116px)] gap-2 bg-muted/50 px-3 py-2 text-xs font-medium text-muted-foreground sm:grid-cols-[minmax(0,1fr)_76px_minmax(0,128px)] sm:gap-3">
                    <span>Encargo</span>
                    <span className="text-center">%</span>
                    <span className="text-right">Valor</span>
                  </div>
                  <div className="divide-y divide-border/50">
                    {[
                      { label: 'FGTS', percentKey: 'fgts_percent', valorKey: 'fgts_valor' },
                      { label: 'INSS', percentKey: 'inss_percent', valorKey: 'inss_valor' },
                      { label: 'RAT', percentKey: 'rat_percent', valorKey: 'rat_valor' },
                      { label: 'Férias', percentKey: 'ferias_percent', valorKey: 'ferias_valor' },
                      { label: '13º salário', percentKey: 'decimo_terceiro_percent', valorKey: 'decimo_terceiro_valor' },
                      { label: 'Vale Transporte', percentKey: 'vale_transporte_percent', valorKey: 'vale_transporte_valor' },
                      { label: 'Vale Alimentação', percentKey: 'vale_alimentacao_percent', valorKey: 'vale_alimentacao_valor' },
                      { label: 'Vale Refeição', percentKey: 'vale_refeicao_percent', valorKey: 'vale_refeicao_valor' },
                      { label: 'Plano de Saúde', percentKey: 'plano_saude_percent', valorKey: 'plano_saude_valor' },
                      { label: 'Outros', percentKey: 'outros_percent', valorKey: 'outros_valor' }
                    ].map((encargo) => (
                      <div key={encargo.label} className="grid grid-cols-[minmax(0,1fr)_72px_minmax(0,116px)] items-center gap-2 px-3 py-1.5 sm:grid-cols-[minmax(0,1fr)_76px_minmax(0,128px)] sm:gap-3 lg:py-1">
                        <Label className="text-xs font-medium leading-tight">{encargo.label}</Label>
                        <div className="relative">
                          <Input aria-label={`${encargo.label} em percentual`} type="text" value={formData[encargo.percentKey as keyof typeof formData]} onChange={(e) => handlePercentChange(encargo.percentKey, e.target.value)} onKeyDown={handleInputKeyDown} onWheel={handleInputWheel} placeholder="0,00" className="h-9 min-w-0 pl-2 pr-5 text-sm tabular-nums lg:h-8" autoComplete="off" />
                          <span className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">%</span>
                        </div>
                        <NumericInputPtBr tipo="valor" min={0} aria-label={`${encargo.label} em reais`} value={parseCurrencyValue(String(formData[encargo.valorKey as keyof typeof formData]))} onChange={(value) => handleValueChange(encargo.valorKey, formatCurrencyInput(value))} className="h-9 min-w-0 text-sm tabular-nums lg:h-8" />
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </div>
            <div className="shrink-0 space-y-3 border-t border-border bg-card px-4 py-3 sm:px-6 sm:py-4">
              <div className="grid grid-cols-3 gap-2 rounded-xl bg-primary/5 px-3 py-3 sm:gap-4 sm:px-4">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-muted-foreground">Custo mensal</p>
                  <p className="mt-1 text-sm font-bold font-display tabular-nums text-primary sm:text-xl">{formatMoney(calculateCustoTotalFormulario())}</p>
                </div>
                <div className="min-w-0 border-l border-border pl-3 sm:pl-4">
                  <p className="text-xs font-medium text-muted-foreground">Horas/Mês</p>
                  <p className="mt-1 text-sm font-semibold font-display tabular-nums text-foreground sm:text-base">{calculateHorasTotais()}h</p>
                </div>
                <div className="min-w-0 border-l border-border pl-3 sm:pl-4">
                  <p className="text-xs font-medium text-muted-foreground">Custo/Hora</p>
                  <p className="mt-1 text-sm font-semibold font-display tabular-nums text-magenta-purple sm:text-base">
                    {calculateHorasTotais() > 0 ? formatMoney(calculateCustoPorHora(), { minimumFractionDigits: 4, maximumFractionDigits: 4 }) : "—"}
                  </p>
                </div>
              </div>
              <div className="flex gap-2 sm:justify-end">
                <Button variant="outline" onClick={() => setIsModalOpen(false)} className="flex-1 rounded-xl sm:flex-none sm:px-6">
                  Cancelar
                </Button>
                <Button onClick={handleSave} className="flex-1 rounded-xl sm:flex-none sm:px-8">
                  {editingFuncionario ? 'Atualizar' : 'Salvar'}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <Card className="overflow-hidden border-border/70">
        <div className="h-1 bg-gradient-brand-horizontal" />
        <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 sm:py-5">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Total da Folha</p>
            <p className="mt-1 text-2xl font-bold font-display tracking-tight tabular-nums text-primary">{formatCurrency(getTotalFolha())}</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Users className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Funcionários</p>
              <p className="text-lg font-semibold font-display tabular-nums text-foreground">{funcionarios.length}</p>
            </div>
          </div>
        </div>
      </Card>
      {funcionarios.length === 0 ? (
        <Card className="border-border/70">
          <CardContent className="p-12 text-center">
            <User className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-40" />
            <p className="text-sm font-medium font-display mb-1">{localizeText("Nenhum funcionário cadastrado")}</p>
            <p className="text-xs text-muted-foreground">Clique em "Novo Funcionário" para começar</p>
          </CardContent>
        </Card>
      ) : (
        <Card className="overflow-hidden border-border/70">
          <div className="hidden grid-cols-[minmax(0,1fr)_92px_100px_112px_108px] items-center gap-3 border-b border-border bg-muted/50 px-5 py-3 text-xs font-medium text-muted-foreground lg:grid">
            <span>Funcionário</span>
            <span>Tipo</span>
            <span className="text-right">Custo/Hora</span>
            <span className="text-right">Custo mensal</span>
            <span className="text-right">Ações</span>
          </div>
          <ul aria-label="Funcionários" className="divide-y divide-border/60">
            {funcionarios.map((funcionario) => (
              <li key={funcionario.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 px-4 py-4 transition-colors hover:bg-muted/30 lg:grid-cols-[minmax(0,1fr)_92px_100px_112px_108px] lg:gap-y-0 lg:px-5 lg:py-3">
                <div className="col-span-2 col-start-1 row-start-1 flex min-w-0 items-center gap-3 lg:col-span-1">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-xs font-semibold font-display text-primary" aria-hidden="true">
                    {funcionario.nome.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join('') || '—'}
                  </div>
                  <div className="min-w-0">
                    <p className="break-words text-sm font-semibold font-display leading-tight text-foreground">{funcionario.nome}</p>
                    <p className="mt-1 break-words text-xs text-muted-foreground">{funcionario.cargo}</p>
                  </div>
                </div>
                <div className="col-start-1 row-start-2 lg:col-start-2 lg:row-start-1">
                  <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${funcionario.tipo_mao_obra === 'direta' ? 'bg-green-500/10 text-green-700 dark:text-green-400' : 'bg-primary/10 text-primary'}`}>
                    {funcionario.tipo_mao_obra === 'direta' ? 'Direta' : 'Indireta'}
                  </span>
                </div>
                <div className="col-start-2 row-start-2 min-w-0 text-right lg:col-start-3 lg:row-start-1">
                  <p className="text-xs text-muted-foreground lg:hidden">Custo/Hora</p>
                  <p className="text-sm font-semibold tabular-nums text-magenta-purple">{formatMoney(calculateCustoPorHoraFuncionario(funcionario))}</p>
                </div>
                <div className="col-start-3 row-start-2 min-w-0 text-right lg:col-start-4 lg:row-start-1">
                  <p className="text-xs text-muted-foreground lg:hidden">Custo mensal</p>
                  <p className="text-sm font-bold font-display tabular-nums text-foreground">{formatMoney(calculateCustoTotal(funcionario))}</p>
                </div>
                <div className="col-start-3 row-start-1 flex justify-end gap-1 lg:col-start-5">
                  <Button aria-label={`Editar ${funcionario.nome}`} title="Editar" size="sm" variant="ghost" onClick={() => handleEdit(funcionario)} className="h-8 w-8 rounded-lg p-0 text-muted-foreground hover:text-primary">
                    <Edit className="h-4 w-4" />
                  </Button>
                  <Button aria-label={`Duplicar ${funcionario.nome}`} title="Duplicar" size="sm" variant="ghost" onClick={() => handleDuplicate(funcionario)} className="h-8 w-8 rounded-lg p-0 text-muted-foreground hover:text-primary">
                    <Copy className="h-4 w-4" />
                  </Button>
                  <Button aria-label={`Excluir ${funcionario.nome}`} title="Excluir" size="sm" variant="ghost" onClick={() => handleDelete(funcionario.id)} className="h-8 w-8 rounded-lg p-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
