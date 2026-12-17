import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FolhaPagamento } from '../FolhaPagamento';

const m = vi.hoisted(() => ({ userId: 'account-a', user: { id: 'account-a' }, from: vi.fn(), eq: vi.fn(), write: vi.fn(), toast: vi.fn() }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: m.user }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: m.toast }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: m.from } }));
const legado = { id: 'employee', nome: 'Pessoa sintética', cargo: 'Produção', tipo_mao_obra: 'direta',
  salario_base: 2000, adicional: 0, desconto: 0, fgts_percent: 0, fgts_valor: 0, inss_percent: 0, inss_valor: 0,
  rat_percent: 0, rat_valor: 0, ferias_percent: 15, ferias_valor: 300, vale_transporte_percent: 0, vale_transporte_valor: 0,
  vale_alimentacao_percent: 0, vale_alimentacao_valor: 0, vale_refeicao_percent: 0, vale_refeicao_valor: 0,
  plano_saude_percent: 0, plano_saude_valor: 0, outros_percent: 0, outros_valor: 0, horas_por_dia: 8,
  dias_por_semana: 5, semanas_por_mes: 4, ativo: true, created_at: '' };
beforeEach(() => {
  vi.clearAllMocks(); legado.ferias_valor = 300; legado.ferias_percent = 15; m.userId = 'account-a'; m.user = { id: 'account-a' };
  m.from.mockImplementation(() => {
    let writing = false;
    const query = { select: () => query, eq: m.eq, order: async () => ({ data: m.userId === 'account-a' ? [legado] : [], error: null }),
      update: (payload: unknown) => { writing = true; m.write(payload); return query; },
      insert: (payload: unknown) => { writing = true; m.write(payload); return query; },
      then: (done: (result: unknown) => unknown) => Promise.resolve({ data: writing ? null : [legado], error: null }).then(done) };
    m.eq.mockReturnValue(query); return query;
  });
});
afterEach(cleanup);

it('abre legado com 13º zero, salva rubricas separadas e restringe a escrita à conta', async () => {
  render(<FolhaPagamento />);
  fireEvent.click(await screen.findByRole('button', { name: 'Editar Pessoa sintética' }));
  expect(screen.getByLabelText('13º salário em percentual')).toHaveValue('0');
  expect(screen.queryByText(/Cadastros antigos podem conter/)).not.toBeInTheDocument();
  expect(screen.getByLabelText('Férias em percentual')).toHaveValue('15');
  fireEvent.change(screen.getByLabelText('Férias em percentual'), { target: { value: '10' } });
  fireEvent.change(screen.getByLabelText('13º salário em percentual'), { target: { value: '5' } });
  fireEvent.click(screen.getByRole('button', { name: /^Atualizar$/ }));
  await waitFor(() => expect(m.write).toHaveBeenCalledWith(expect.objectContaining({ user_id: 'account-a',
    ferias_percent: 10, ferias_valor: 200, decimo_terceiro_percent: 5, decimo_terceiro_valor: 100, custo_por_hora: 14.38 })));
  expect(m.eq).toHaveBeenCalledWith('user_id', 'account-a');
  expect(m.eq).toHaveBeenCalledWith('id', 'employee');
});
it('não salva taxas negativas ou inválidas', async () => {
  render(<FolhaPagamento />);
  fireEvent.click(await screen.findByRole('button', { name: 'Editar Pessoa sintética' }));
  fireEvent.change(screen.getByLabelText('13º salário em percentual'), { target: { value: '-5' } });
  fireEvent.click(screen.getByRole('button', { name: /^Atualizar$/ }));
  expect(m.write).not.toHaveBeenCalled();
  expect(m.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Provisões inválidas' }));
});
it('descarta a lista e a edição ao trocar de conta', async () => {
  const view = render(<FolhaPagamento />);
  fireEvent.click(await screen.findByRole('button', { name: 'Editar Pessoa sintética' }));
  m.userId = 'account-b'; m.user = { id: 'account-b' }; view.rerender(<FolhaPagamento />);
  await screen.findByText('Nenhum funcionário cadastrado');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.queryByText('Pessoa sintética')).not.toBeInTheDocument();
  expect(m.write).not.toHaveBeenCalled();
  expect(m.eq).toHaveBeenCalledWith('user_id', 'account-b');
});
it('mantém centavos editados em reais e sincroniza percentual com mudança de salário', async () => {
  render(<FolhaPagamento />);
  fireEvent.click(await screen.findByRole('button', { name: 'Editar Pessoa sintética' }));
  const reais = screen.getByLabelText('13º salário em reais');
  fireEvent.focus(reais);
  fireEvent.change(reais, { target: { value: '100,01' } });
  fireEvent.blur(reais);
  expect(Number((screen.getByLabelText('13º salário em percentual') as HTMLInputElement).value.replace(',', '.'))).toBeCloseTo(5.0005);
  const base = screen.getByLabelText('Salário Bruto *');
  fireEvent.focus(base);
  fireEvent.change(base, { target: { value: '3.000,00' } });
  fireEvent.blur(base);
  fireEvent.click(screen.getByRole('button', { name: /^Atualizar$/ }));
  await waitFor(() => expect(m.write).toHaveBeenCalledWith(expect.objectContaining({ salario_base: 3000, decimo_terceiro_valor: 100.01 })));
  const payload = m.write.mock.calls[0][0];
  expect(Math.round(payload.salario_base * payload.decimo_terceiro_percent) / 100).toBe(100.01);
});
it('novo cadastro inicia ambas as provisões em zero e grava jornada decimal coerente', async () => {
  render(<FolhaPagamento />);
  fireEvent.click(await screen.findByRole('button', { name: 'Novo Funcionário' }));
  fireEvent.change(screen.getByLabelText('Nome *'), { target: { value: 'Nova pessoa sintética' } });
  fireEvent.change(screen.getByLabelText('Cargo *'), { target: { value: 'Produção' } });
  const base = screen.getByLabelText('Salário Bruto *');
  fireEvent.focus(base); fireEvent.change(base, { target: { value: '2.000,00' } }); fireEvent.blur(base);
  fireEvent.click(screen.getByRole('button', { name: /^Salvar$/ }));
  await waitFor(() => expect(m.write).toHaveBeenCalledWith(expect.objectContaining({ ferias_percent: 0, ferias_valor: 0,
    decimo_terceiro_percent: 0, decimo_terceiro_valor: 0, semanas_por_mes: 4.33, horas_totais_mes: 173.2, custo_por_hora: 11.55 })));
});

it('não normaliza férias legadas não editadas ao salvar outro campo', async () => {
  legado.ferias_valor = 0; // O custo legado usa percentual; preservar também o valor bruto salvo.
  render(<FolhaPagamento />);
  fireEvent.click(await screen.findByRole('button', { name: 'Editar Pessoa sintética' }));
  fireEvent.change(screen.getByLabelText('Cargo *'), { target: { value: 'Novo cargo sintético' } });
  fireEvent.click(screen.getByRole('button', { name: /^Atualizar$/ }));
  await waitFor(() => expect(m.write).toHaveBeenCalledWith(expect.objectContaining({ ferias_percent: 15, ferias_valor: 0,
    decimo_terceiro_percent: 0, decimo_terceiro_valor: 0, custo_por_hora: 14.38 })));
});

it('não apaga uma provisão fixa legada ao alterar o salário base', async () => {
  legado.ferias_percent = 0; legado.ferias_valor = 100.01;
  render(<FolhaPagamento />);
  fireEvent.click(await screen.findByRole('button', { name: 'Editar Pessoa sintética' }));
  const base = screen.getByLabelText('Salário Bruto *');
  fireEvent.focus(base); fireEvent.change(base, { target: { value: '3.000,00' } }); fireEvent.blur(base);
  fireEvent.click(screen.getByRole('button', { name: /^Atualizar$/ }));
  await waitFor(() => expect(m.write).toHaveBeenCalledWith(expect.objectContaining({ salario_base: 3000, ferias_valor: 100.01, decimo_terceiro_valor: 0 })));
  const payload = m.write.mock.calls[0][0];
  expect(Math.round(payload.salario_base * payload.ferias_percent) / 100).toBe(100.01);
});
