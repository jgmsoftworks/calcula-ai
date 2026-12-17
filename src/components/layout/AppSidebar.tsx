import { localizeText } from '@/i18n/localizeText';
import { useTranslation as usePortugalTranslation } from 'react-i18next';
import { preloadRoute } from '@/lib/routePreload';
import { NavLink, useLocation } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Calculator,
  Home,
  Package,
  Refrigerator,
  Building2,
  TrendingUp,
  ChefHat,
  Crown,
  Users,
  CreditCard,
  ArrowRightFromLine,
  ShieldCheck,
  AlertTriangle,
  ChevronDown,
  List,
  ArrowLeftRight,
  History,

  AlertOctagon,
  BarChart3,
  Receipt,
  Percent,
  CalendarDays,
  Calendar as CalendarIcon,
  ClipboardList,
  Activity,
  Layers,
  CirclePlay,
} from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarHeader } from '@/components/ui/sidebar';
import { useSidebar } from '@/components/ui/sidebar-context';
import { useAuth } from '@/hooks/useAuth';
import { useTranslation } from 'react-i18next';

export function AppSidebar({ contained = false }: { contained?: boolean }) {
  usePortugalTranslation();
  const { t } = useTranslation();
  const { state, isMobile, setOpenMobile } = useSidebar();
  const location = useLocation();
  const { isAdmin, user } = useAuth();
  const queryClient = useQueryClient();
  const currentPath = location.pathname;
  const isCollapsed = !isMobile && state === 'collapsed';

  const prefetchNavigation = (path: string) => {
    preloadRoute(path);
    if (path !== '/receitas' || !user?.id || currentPath === '/receitas') return;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (connection?.saveData || connection?.effectiveType?.includes('2g')) return;
    const owner = user.id;
    // Start the authenticated read while the lazy route is downloading.
    void import('@/lib/receitasData').then(({ receitasListQueryOptions }) =>
      queryClient.prefetchQuery(receitasListQueryOptions(owner))).catch(() => { /* The route handles loading errors. */ });
  };

  const handleNavigate = () => {
    if (isMobile) setOpenMobile(false);
  };

  const businessNavigationItems = [
    { title: t('home.title'), url: '/', icon: Home },
    {
      title: t('nav.estoque'),
      url: '/estoque',
      icon: Package,
      children: [
        { title: t('nav.listaProdutos'), url: '/estoque', icon: List, exact: true },
        { title: 'Geladeira', url: '/estoque/geladeira', icon: Refrigerator },
        { title: t('nav.movimentacoes'), url: '/estoque/movimentacoes', icon: ArrowLeftRight },
        { title: t('nav.historicoGeral'), url: '/estoque/historico', icon: History },
        { title: 'Perdas', url: '/estoque/perdas', icon: AlertOctagon },
      ],
    },
    {
      title: t('nav.precificacao'),
      url: '/precificacao',
      icon: Calculator,
      children: [
        { title: t('pages.precificacao.mediaFaturamento'), url: '/precificacao/media-faturamento', icon: TrendingUp },
        { title: t('pages.custos.despesasFixas'), url: '/precificacao/despesas-fixas', icon: Receipt },
        { title: t('pages.custos.folhaPagamento'), url: '/precificacao/folha-pagamento', icon: Users },
        { title: t('pages.custos.encargosVenda'), url: '/precificacao/encargos-venda', icon: Percent },
        { title: t('pages.precificacao.markups'), url: '/precificacao/markups', icon: Calculator },
      ],
    },
    { title: t('nav.receitas'), url: '/receitas', icon: ChefHat },
    {
      title: 'Produção',
      url: '/producao',
      icon: CalendarDays,
      children: [
        { title: 'Cronograma', url: '/producao/cronograma', icon: ClipboardList },
        { title: 'Agenda', url: '/producao/agenda', icon: CalendarIcon },
      ],
    },
    {
      title: 'Relatórios',
      url: '/relatorios',
      icon: BarChart3,
      children: [
        { title: t('nav.estoque'), url: '/relatorios/estoque', icon: Package },
        { title: 'Perdas', url: '/relatorios/perdas', icon: AlertOctagon },
        { title: 'Produtividade', url: '/relatorios/produtividade', icon: Activity },
      ],
    },
  ];

  const businessItems = [
    { title: t('nav.perfil'), url: '/perfil', icon: Building2 },
    { title: t('nav.planos'), url: '/planos', icon: Crown },
    { title: 'Minha Privacidade', url: '/minha-privacidade', icon: ShieldCheck },
  ];

  const adminNavigationItems = [
    { title: t('nav.dashboard'), url: '/', icon: Home },
    { title: 'Aulas e tutoriais', url: '/tutorial', icon: CirclePlay },
    { title: t('nav.usuarios'), url: '/admin-usuarios', icon: Users },
    { title: t('nav.afiliados'), url: '/afiliados', icon: Crown },
  ];

  const adminItems = [
    { title: t('nav.gerenciarUsuarios'), url: '/admin/usuarios', icon: Users },
    { title: 'Inadimplência', url: '/admin/inadimplencia', icon: AlertTriangle },
    { title: 'Painel Stripe', url: '/admin/stripe', icon: CreditCard },
    { title: 'Planos e Assinaturas', url: '/admin/planos', icon: Layers },
    { title: 'Segurança', url: '/admin/security', icon: ShieldCheck },
    { title: t('nav.configuracoes'), url: '/admin-configuracoes', icon: Building2 },
  ];

  const navigationItems: Array<{ title: string; url: string; icon: import('lucide-react').LucideIcon; children?: CollapsibleSubmenuProps['item']['children'] }> = isAdmin ? adminNavigationItems : businessNavigationItems;
  const toolsItems = isAdmin ? adminItems : businessItems;

  const isActive = (path: string) => {
    if (path === '/') return currentPath === '/';
    return currentPath.startsWith(path);
  };

  return (
    <Sidebar
      className={`${isCollapsed ? 'w-14' : 'w-64'} max-w-[88vw] transition-smooth border-r-0 ${contained ? 'absolute h-full' : ''}`}
      collapsible="icon"
    >
      {/* Brand line at top */}
      <div className="brand-line w-full" />

      {/* Header */}
      <SidebarHeader className={`p-4 ${isCollapsed ? 'px-2' : 'px-5'}`}>
        <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'w-full'}`}>
          {isCollapsed ? (
            <img
              src="/lovable-uploads/51eac01a-23f2-4ae9-b4d9-3185f48d4798.png"
              alt="CalculaAi"
              className="h-9 w-9 object-contain"
            />
          ) : (
            <div className="w-full space-y-2">
              <img
                src="/lovable-uploads/0e811681-8a8b-43c8-a9cd-3f9b5fda38c5.png"
                alt={localizeText("CalculaAi - Precificação Inteligente")}
                className="h-9 w-full object-contain object-left"
              />
              {isAdmin && (
                <div className="flex items-center">
                  <span className="px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-gradient-brand text-white rounded-full">
                    Admin
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent className="px-3 pb-[env(safe-area-inset-bottom)]">
        {/* Main Navigation */}
        <SidebarGroup className="py-2">
          {!isCollapsed && (
            <SidebarGroupLabel className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/60 mb-1 px-3">
              {isAdmin ? t('nav.admin') : t('nav.menu')}
            </SidebarGroupLabel>
          )}
          <SidebarGroupContent>
            <SidebarMenu className="space-y-0.5">
              {navigationItems.map((item) => {
                const hasChildren = 'children' in item && Array.isArray(item.children) && item.children.length > 0;
                const parentMatched =
                  item.url === '/'
                    ? currentPath === '/'
                    : currentPath === item.url || currentPath.startsWith(item.url + '/') || (item.url === '/estoque' && currentPath.startsWith('/movimentacao'));

                if (hasChildren && 'children' in item && item.children && !isCollapsed) {
                  return (
                    <SidebarMenuItem key={item.url}>
                      <CollapsibleSubmenu
                        item={{ ...item, children: item.children }}
                        parentMatched={parentMatched}
                        currentPath={currentPath}
                        onNavigate={handleNavigate}
                      />
                    </SidebarMenuItem>
                  );
                }

                const active = parentMatched;
                return (
                  <SidebarMenuItem key={item.url}>
                    <SidebarMenuButton asChild>
                      <NavLink
                        to={item.url}
                        onPointerEnter={() => prefetchNavigation(item.url)}
                        onFocus={() => prefetchNavigation(item.url)}
                        onTouchStart={() => prefetchNavigation(item.url)}
                        end={item.url === '/'}
                        onClick={() => { prefetchNavigation(item.url); handleNavigate(); }}
                        className={`
                          relative flex min-h-11 items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium
                          transition-all duration-200 group
                          ${active
                            ? 'bg-primary text-primary-foreground shadow-brand'
                            : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                          }
                          ${isCollapsed ? 'justify-center px-2' : ''}
                        `}
                      >
                        <item.icon className={`h-[18px] w-[18px] flex-shrink-0 ${active ? '' : 'group-hover:text-primary'} transition-colors`} />
                        {!isCollapsed && <span>{item.title}</span>}
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {/* Admin tools remain in the sidebar. Business settings live in the user menu. */}
        {isAdmin && <SidebarGroup className="py-2">
          {!isCollapsed && (
            <SidebarGroupLabel className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/60 mb-1 px-3">
              {isAdmin ? t('nav.sistema') : t('nav.settings')}
            </SidebarGroupLabel>
          )}
          <SidebarGroupContent>
            <SidebarMenu className="space-y-0.5">
              {toolsItems.map((item) => {
                const active = isActive(item.url);
                return (
                  <SidebarMenuItem key={item.url}>
                    <SidebarMenuButton asChild>
                      <NavLink
                        to={item.url}
                        onPointerEnter={() => preloadRoute(item.url)}
                        onFocus={() => preloadRoute(item.url)}
                        onTouchStart={() => preloadRoute(item.url)}
                        onClick={handleNavigate}
                        className={`
                          relative flex min-h-11 items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium
                          transition-all duration-200 group
                          ${active
                            ? 'bg-primary text-primary-foreground shadow-brand'
                            : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                          }
                          ${isCollapsed ? 'justify-center px-2' : ''}
                        `}
                      >
                        <item.icon className={`h-[18px] w-[18px] flex-shrink-0 ${active ? '' : 'group-hover:text-primary'} transition-colors`} />
                        {!isCollapsed && <span>{item.title}</span>}
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>}
      </SidebarContent>
    </Sidebar>
  );
}

interface CollapsibleSubmenuProps {
  item: {
    title: string;
    url: string;
    icon: import('lucide-react').LucideIcon;
    children: Array<{ title: string; url: string; icon: import('lucide-react').LucideIcon; exact?: boolean }>;
  };
  parentMatched: boolean;
  currentPath: string;
  onNavigate: () => void;
}

function CollapsibleSubmenu({ item, parentMatched, currentPath, onNavigate }: CollapsibleSubmenuProps) {
  usePortugalTranslation();
  const [open, setOpen] = useState(parentMatched);

  useEffect(() => {
    if (parentMatched) setOpen(true);
  }, [parentMatched]);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className={`
            relative flex min-h-11 w-full items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium
            transition-all duration-200 group
            ${parentMatched
              ? 'bg-primary/10 text-foreground'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
            }
          `}
        >
          <item.icon className={`h-[18px] w-[18px] flex-shrink-0 ${parentMatched ? 'text-primary' : 'group-hover:text-primary'} transition-colors`} />
          <span className="flex-1 text-left">{item.title}</span>
          <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down">
        <div className="ml-3 mt-1 space-y-0.5 border-l border-border/40 pl-3">
          {item.children.map((child) => {
            const childActive = child.exact
              ? currentPath === child.url
              : currentPath === child.url || currentPath.startsWith(child.url + '/');
            return (
              <NavLink
                key={child.url}
                to={child.url}
                onPointerEnter={() => preloadRoute(child.url)}
                onFocus={() => preloadRoute(child.url)}
                onTouchStart={() => preloadRoute(child.url)}
                end={child.exact}
                onClick={onNavigate}
                className={`
                  relative flex min-h-11 items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium
                  transition-all duration-200 group
                  ${childActive
                    ? 'bg-primary text-primary-foreground shadow-brand'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                  }
                `}
              >
                <child.icon className={`h-4 w-4 flex-shrink-0 ${childActive ? '' : 'group-hover:text-primary'} transition-colors`} />
                <span>{child.title}</span>
              </NavLink>
            );
          })}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
