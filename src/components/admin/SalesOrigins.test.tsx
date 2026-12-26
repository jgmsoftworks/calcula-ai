import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { SalesOrigins } from './SalesOrigins';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke } } }));

afterEach(() => {
  cleanup();
  invoke.mockReset();
});

const first = { email: 'one@example.invalid', created: 1798171200, amount: 5988,
  subscriptionId: 'sub_one', adId: '120249476737550539' };
const second = { ...first, email: 'two@example.invalid', subscriptionId: 'sub_two',
  amount: 990, adId: '120249476737560539' };
const other = { ...first, email: null, subscriptionId: 'sub_other', amount: 4990, adId: null };

it('shows gross BRL from cents and filters sales without confusing two similar ad IDs', async () => {
  invoke.mockResolvedValueOnce({ data: { sales: [first, second, other], truncated: false } });
  render(<SalesOrigins />);
  const list = within(await screen.findByRole('list', { name: 'Vendas por anúncio' }));
  expect(invoke).toHaveBeenCalledWith('stripe-admin-dashboard', {
    body: { action: 'sales_origin', from: expect.any(String), to: expect.any(String) },
  });
  expect(screen.getByText(/R\$\s*119,68/)).toBeTruthy();
  expect(list.getAllByRole('listitem')).toHaveLength(3);
  fireEvent.click(screen.getByRole('button', { name: /Quanto fica no caixa/ }));
  expect(list.getByText(first.email)).toBeTruthy();
  expect(list.getByText('ID ' + first.adId)).toBeTruthy();
  expect(list.queryByText(second.email)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Quanto sobra na pizza/ }));
  expect(list.getByText(second.email)).toBeTruthy();
  expect(list.getByText('ID ' + second.adId)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Sem atribuição/ }));
  expect(list.getByText('sub_other')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Ver todas/ }));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'TWO@' } });
  expect(list.getAllByRole('listitem')).toHaveLength(1);
  expect(list.getByText(second.email)).toBeTruthy();
});

it('flags a partial report, blocks oversized periods and clears old rows on failure', async () => {
  invoke.mockResolvedValueOnce({ data: { sales: [first], truncated: true } })
    .mockResolvedValueOnce({ error: new Error('unavailable') })
    .mockResolvedValueOnce({ data: { sales: [], truncated: false } });
  render(<SalesOrigins />);
  expect(await screen.findByText(/Resultado parcial/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('De'), { target: { value: '2026-01-01' } });
  fireEvent.change(screen.getByLabelText('Até'), { target: { value: '2026-02-01' } });
  expect(screen.getByText(/Escolha um período válido/)).toBeTruthy();
  expect(invoke).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByLabelText('Até'), { target: { value: '2026-01-31' } });
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar período' }));
  expect(await screen.findByText(/consulta à Stripe falhou/)).toBeTruthy();
  expect(screen.queryByText(first.email)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }));
  expect(await screen.findByText(/Nenhuma venda paga/)).toBeTruthy();
});
