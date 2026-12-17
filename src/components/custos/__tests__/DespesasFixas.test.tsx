import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DespesasFixas } from '../DespesasFixas';
import { formatters } from '@/lib/formatters';

const state = vi.hoisted(() => ({
  user: { id: 'account-synthetic' },
  from: vi.fn(),
  toast: vi.fn(),
  write: vi.fn()
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: state.toast }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: state.from } }));

const categories = [{ id: 'estrutura', nome: 'Estrutura', ativo: true, created_at: '' }];
const expenses = [
  { id: 'a', nome: 'Aluguel sintético', descricao: 'Contrato da loja', valor: 125.5, categoria_id: 'estrutura', ativo: true, created_at: '' },
  { id: 'b', nome: 'Outras despesas', valor: 74.5, categoria_id: null, ativo: true, created_at: '' }
];

beforeEach(() => {
  vi.clearAllMocks();
  state.from.mockImplementation((table: string) => {
    const data = table === 'categorias_despesas_fixas' ? categories : expenses;
    const query = {
      select: () => query,
      eq: () => query,
      order: async () => ({ data, error: null }),
      update: (payload: unknown) => { state.write(payload); return query; },
      delete: () => { state.write('delete'); return query; },
      insert: (payload: unknown) => { state.write(payload); return query; },
      then: (done: (result: unknown) => unknown) => Promise.resolve({ data, error: null }).then(done)
    };
    return query;
  });
});
afterEach(cleanup);

it('exibe total geral e filtra a lista sem mudar valores ou gravar dados', async () => {
  render(<DespesasFixas />);
  const list = await screen.findByRole('list', { name: 'Despesas fixas' });
  expect(within(list).getAllByRole('listitem')).toHaveLength(2);
  expect(screen.getByText(formatters.valor(200).replace(/\s+/g, ' '))).toBeInTheDocument();
  fireEvent.keyDown(screen.getByLabelText('Categoria'), { key: 'ArrowDown' });
  fireEvent.keyDown(await screen.findByRole('option', { name: /Estrutura/ }), { key: 'Enter' });
  await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(1));
  expect(within(list).getByText('Aluguel sintético')).toBeInTheDocument();
  expect(within(list).queryByText('Outras despesas')).not.toBeInTheDocument();
  expect(screen.getByText('Total da categoria')).toBeInTheDocument();
  expect(screen.getByText(formatters.valor(200).replace(/\s+/g, ' '))).toBeInTheDocument();
  expect(state.write).not.toHaveBeenCalled();
});

it('abre a edição com os campos existentes e cancela sem persistir', async () => {
  render(<DespesasFixas />);
  fireEvent.click(await screen.findByRole('button', { name: 'Editar Aluguel sintético' }));
  const dialog = await screen.findByRole('dialog', { name: 'Editar Despesa' });
  expect(within(dialog).getByLabelText('Nome da despesa')).toHaveValue('Aluguel sintético');
  expect(within(dialog).getByLabelText('Descrição (opcional)')).toHaveValue('Contrato da loja');
  expect(within(dialog).getByLabelText('Valor mensal')).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(state.write).not.toHaveBeenCalled();
});
