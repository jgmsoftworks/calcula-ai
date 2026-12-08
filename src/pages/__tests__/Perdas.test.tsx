import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Perda } from '@/types/perdas';
import { formatBRL } from '@/lib/formatters';
import Perdas from '../Perdas';

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('@/hooks/usePerdas', () => ({ usePerdas: () => ({ fetchPerdas: mocks.fetch }) }));
vi.mock('@/components/estoque/perdas/RegistrarPerdaModal', () => ({
  RegistrarPerdaModal: ({ open, onSaved }: { open: boolean; onSaved: () => void }) => (
    open ? <button onClick={onSaved}>Confirmar registro</button> : null
  ),
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.useRealTimers();
});

const produto: Perda = {
  id: 'produto', user_id: 'synthetic-owner', tipo: 'produto', produto_id: 'farinha', receita_id: null,
  nome_item: 'Farinha', quantidade: 1, custo_unitario: 18, custo_total: 18, motivo: 'Vencimento',
  motivo_outro: null, observacao: null, responsavel: null, data_perda: '2026-12-15T12:00:00Z',
  created_at: '', updated_at: '',
};

it('opens on the business month and updates the history and totals with the arrows', async () => {
  vi.setSystemTime(new Date('2027-01-01T01:00:00Z'));
  mocks.fetch.mockResolvedValueOnce([produto]).mockResolvedValueOnce([]).mockResolvedValueOnce([produto]);
  render(<Perdas />);

  expect(await screen.findByText('Farinha')).toBeInTheDocument();
  expect(screen.getByText(/dezembro de 2026/i)).toBeInTheDocument();
  expect(mocks.fetch).toHaveBeenLastCalledWith({ dataInicio: '2026-12-01', dataFim: '2026-12-31' });
  expect(within(screen.getByText('Total perdido').parentElement!).getByText(formatBRL(18))).toBeInTheDocument();
  const proximo = screen.getByRole('button', { name: 'Próximo mês' });
  expect(proximo).toBeDisabled();

  fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
  expect(await screen.findByText('Nenhuma perda registrada neste mês.')).toBeInTheDocument();
  expect(screen.queryByText('Farinha')).not.toBeInTheDocument();
  expect(screen.getByText(/novembro de 2026/i)).toBeInTheDocument();
  expect(mocks.fetch).toHaveBeenLastCalledWith({ dataInicio: '2026-11-01', dataFim: '2026-11-30' });
  expect(within(screen.getByText('Total perdido').parentElement!).getByText(formatBRL(0))).toBeInTheDocument();

  fireEvent.click(proximo);
  expect(await screen.findByText('Farinha')).toBeInTheDocument();
  expect(proximo).toBeDisabled();
});

it('returns to the current month when a loss is registered from a previous month', async () => {
  vi.setSystemTime(new Date('2027-01-15T12:00:00Z'));
  mocks.fetch.mockResolvedValueOnce([]).mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ ...produto, data_perda: '2027-01-15T12:00:00Z' }]);
  render(<Perdas />);
  await screen.findByText('Nenhuma perda registrada neste mês.');

  fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
  expect(await screen.findByText('Nenhuma perda registrada neste mês.')).toBeInTheDocument();
  expect(mocks.fetch).toHaveBeenLastCalledWith({ dataInicio: '2026-12-01', dataFim: '2026-12-31' });

  fireEvent.click(screen.getByRole('button', { name: 'Registrar perda' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar registro' }));
  expect(await screen.findByText('Farinha')).toBeInTheDocument();
  expect(screen.getByText(/janeiro de 2027/i)).toBeInTheDocument();
  expect(mocks.fetch).toHaveBeenLastCalledWith({ dataInicio: '2027-01-01', dataFim: '2027-01-31' });
});

it('replaces month navigation with a date range, applies it on Filter, and restores the selected month on close', async () => {
  vi.setSystemTime(new Date('2027-01-15T12:00:00Z'));
  mocks.fetch.mockResolvedValueOnce([]).mockResolvedValueOnce([produto])
    .mockResolvedValueOnce([]).mockResolvedValueOnce([produto]);
  render(<Perdas />);
  await screen.findByText('Nenhuma perda registrada neste mês.');

  fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
  await screen.findByText('Farinha');
  fireEvent.click(screen.getByRole('button', { name: /dezembro de 2026/i }));

  const inicio = screen.getByLabelText('Data inicial');
  const fim = screen.getByLabelText('Data final');
  expect(inicio).toHaveValue('2026-12-01');
  expect(inicio).toHaveFocus();
  expect(fim).toHaveValue('2026-12-31');
  expect(screen.queryByRole('button', { name: 'Mês anterior' })).not.toBeInTheDocument();

  fireEvent.change(inicio, { target: { value: '2026-12-05' } });
  fireEvent.change(fim, { target: { value: '2026-12-05' } });
  expect(mocks.fetch).toHaveBeenCalledTimes(2);

  fireEvent.click(screen.getByRole('button', { name: 'Filtrar' }));
  expect(await screen.findByText('Nenhuma perda registrada neste período.')).toBeInTheDocument();
  expect(mocks.fetch).toHaveBeenLastCalledWith({ dataInicio: '2026-12-05', dataFim: '2026-12-05' });
  expect(within(screen.getByText('Total perdido').parentElement!).getByText(formatBRL(0))).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Voltar ao mês inteiro' }));
  expect(await screen.findByText('Farinha')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /dezembro de 2026/i })).toHaveFocus();
  expect(mocks.fetch).toHaveBeenLastCalledWith({ dataInicio: '2026-12-01', dataFim: '2026-12-31' });
});

it('keeps the current results when the end date precedes the start date or a date is missing', async () => {
  vi.setSystemTime(new Date('2026-12-15T12:00:00Z'));
  mocks.fetch.mockResolvedValue([produto]);
  render(<Perdas />);
  await screen.findByText('Farinha');
  fireEvent.click(screen.getByRole('button', { name: /dezembro de 2026/i }));

  const filtro = screen.getByRole('button', { name: 'Filtrar' });
  const fim = screen.getByLabelText('Data final');
  fireEvent.change(fim, { target: { value: '2026-11-30' } });
  fireEvent.click(filtro);
  expect(screen.getByRole('alert')).toHaveTextContent('A data final deve ser igual ou posterior');

  fireEvent.change(fim, { target: { value: '' } });
  fireEvent.click(filtro);
  expect(screen.getByRole('alert')).toHaveTextContent('Informe as datas inicial e final válidas');
  expect(screen.getByText('Farinha')).toBeInTheDocument();
  expect(mocks.fetch).toHaveBeenCalledTimes(1);
});
