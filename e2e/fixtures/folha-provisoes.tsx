import { createRoot } from 'react-dom/client';
import { AuthContext, type AuthContextType } from '../../src/hooks/useAuth';
import { FolhaPagamento } from '../../src/components/custos/FolhaPagamento';
import { Toaster } from '../../src/components/ui/toaster';
import '../../src/index.css';
import '../../src/i18n';

// Sem sessão real. Requisições são interceptadas pelas fixtures de teste.
const auth: AuthContextType = { user: { id: 'synthetic-owner', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' },
  session: null, loading: false, emailVerified: true, isAdmin: false, isFornecedor: false,
  signUp: async () => ({ data: { user: null, session: null }, error: null }), signIn: async () => ({ error: null }),
  signInWithGoogle: async () => ({ error: null, openedInNewTab: false }), signOut: async () => {},
  resetPassword: async () => ({ error: null }), resendConfirmation: async () => ({ error: null }) };
export default function FolhaFixture() {
  return <AuthContext.Provider value={auth}><main className="mx-auto max-w-5xl p-4"><FolhaPagamento /><Toaster /></main></AuthContext.Provider>;
}
createRoot(document.getElementById('root')!).render(<FolhaFixture />);
