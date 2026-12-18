# Salvamento completo de receitas

O editor criava/atualizava a receita e depois gravava cada grupo de componentes em requisições separadas. A edição ignorava erros das requisições de componentes e podia fechar com sucesso; uma criação interrompida podia deixar a receita incompleta e criar outra ao repetir.

## Comportamento

- O botão Criar/Atualizar chama apenas `salvar_receita_completa` para os dados da ficha, ingredientes, sub-receitas, embalagens, passos e mão de obra.
- A função roda com as permissões de quem chama (`SECURITY INVOKER`) e mantém as políticas e os gatilhos de limite/cálculo existentes. Qualquer erro desfaz toda a chamada.
- O formulário gera um ID de receita por abertura. A mesma carga mantém o mesmo ID de tentativa; mudar os dados gera outra tentativa, preservando o ID da receita.
- A receita registra o último ID de tentativa confirmado e o hash do conteúdo. Se a resposta se perder após o commit, repetir a tentativa confirma o resultado anterior sem executar as gravações novamente, inclusive na última vaga do plano.
- O aviso de sucesso e o evento de criação só acontecem após a confirmação completa. Erros mantêm o formulário e os valores em tela.
- A versão da receita e as versões dos componentes carregados são comparadas antes de sobrescrever dados. Isso inclui passos que podem ter sido editados por um controle independente. Um conflito exige conferir a versão salva.
- IDs de componentes, datas de criação e imagens dos passos existentes são preservados. Referências a produtos/receitas/markup/tipos de outra conta são rejeitadas; ciclos de sub-receitas também.

As imagens continuam no fluxo independente de Storage já usado pela aba Geral; a RPC não altera `imagem_url`. Os campos de imagem inativos no formulário principal foram removidos. A garantia de repetição se aplica ao formulário aberto; recarregar a página continua descartando o estado local. Esta alteração não tenta identificar nem apagar registros antigos potencialmente incompletos.

## Duplicação de receitas

O botão Duplicar também usa `salvar_receita_completa`. O cliente lê a ficha e os cinco grupos, verifica os erros de leitura e prepara a cópia com IDs novos para a receita e cada componente. O banco atribui o número sequencial e verifica o limite do plano na mesma transação. A receita de origem não é alterada.

Cliques simultâneos na mesma receita compartilham uma operação. Uma tentativa sem confirmação conserva o mesmo nome, conteúdo e IDs enquanto o card permanecer montado. Repetir não refaz a consulta de limite antes da RPC: a resposta perdida pode corresponder à última vaga já ocupada. A RPC confirma o resultado anterior sem criar outra receita. Após sucesso, um novo clique inicia outra cópia intencional. O estado de tentativa é separado por conta e receita; sair da tela ou recarregá-la encerra essa proteção local.

A duplicação conserva o comportamento anterior para imagens: arquivos e URLs de imagens não são copiados. Esta correção cobre os dados da ficha e os cinco grupos já duplicados anteriormente, incluindo passos em texto; não altera Storage nem tenta reparar cópias históricas.

## Verificação

### Tipo de produto e Geladeira (17/11/2026)

O editor carrega `tipo_produto_id` e a relação `tipos_produto`; a escolha é enviada
na mesma RPC da receita. O formulário exige a seleção antes de Criar/Atualizar:
se estiver vazia, retorna à etapa Projeção, explica o campo pendente e conserva
os demais dados. Essa validação é do editor, sem alterar o schema ou a duplicação.
Receitas antigas sem tipo salvo precisam de uma escolha explícita; não se infere
a categoria pelo nome da receita. Os testes verificam seleção, troca de etapas,
envio, reabertura e persistência SQL na criação e na edição.

A coluna Tipo da Geladeira e o resumo mobile exibem `tipo_produto.nome`, com
“Sem tipo” quando ausente. Desde 18/12/2026, o filtro Tipo de receita usa as
categorias dos itens da Geladeira pelo ID de `tipo_produto`, sem duplicatas,
com a opção “Sem tipo” quando há itens sem categoria. As opções vêm da lista
completa, independentemente da busca, do saldo e da página. A exportação Excel
usa o mesmo filtro e informa a categoria selecionada. A distinção receita
final/sub-receita continua na classificação do markup. Custos e saldos não mudam.
Em Movimentações, os cartões dos itens da Geladeira também mostram esse tipo
abaixo do nome, no lugar do texto genérico “Geladeira”, com a mesma indicação
“Sem tipo” quando ausente. O dado vem da receita já carregada na consulta.
As bolinhas de Movimentações/Geladeira usam o catálogo de tipos da conta,
incluindo tipos com zero itens. Cada uma filtra pelo ID do tipo, combinando com
a busca; contagens e fotos vêm dos itens encontrados antes desse filtro, para
preservar as demais opções. Itens sem tipo ficam em “Sem tipo”. A lista de
produtos comprados mantém suas próprias categorias. Falhas ao carregar tipos
oferecem nova tentativa junto dos itens.
Esta entrega requer somente publicação manual do frontend pelo proprietário na
Lovable; nenhuma migração ou correção automática de registros é necessária.

```sh
npm run test:recipe-db
npx vitest run src/hooks/__tests__/recipe-duplication.test.tsx src/components/receitas/ReceitaForm.save.test.tsx src/pages/__tests__/ReceitaEditor.test.tsx src/hooks/__tests__/recipe-entitlements.test.tsx src/lib/funnel-analytics.test.ts
npx tsc --project tsconfig.app.json --noEmit
npm run build
```

Os testes de banco usam PostgreSQL em PGlite, esquema relevante e funções/gatilhos de cálculo, sequência e limite capturados do projeto. Auth e a consulta de acesso são simuladas. Eles verificam rollback em cada um dos cinco grupos, criação/repetição, limite, RLS, referências entre contas, conflitos, metadados e permissão anônima. Não usam dados nem credenciais de produção. Os testes React usam o formulário, a aba de ingredientes e o hook reais, com respostas de RPC controladas.

Os testes da duplicação exercitam o hook real, falhas de leitura/escrita, confirmação inválida, clique repetido, nova cópia após sucesso e repetição após perda da resposta. Os testes PostgreSQL também recebem a carga gerada pelo mesmo helper de duplicação usado no frontend, verificam rollback em cada grupo e a integridade das linhas da origem.

## Publicação e reversão

Aplicar a migração `atomic_recipe_save` antes do frontend. Ela acrescenta dois campos opcionais e uma função nova, compatíveis com o frontend anterior. Conferir a assinatura/ACL no banco e a chamada `salvar_receita_completa` no bundle publicado. O rollback do frontend pode ser feito mantendo a migração aditiva; não apagar os registros de receitas.

A extensão para Duplicar reutiliza essa migração e não exige nova alteração de banco. Publicar o frontend atualizado.
# Markup obrigatório

Criação, edição e duplicação pelo salvamento completo exigem `markup_id` explícito.
O editor mostra a etapa Precificação e conserva os dados preenchidos quando a
seleção está vazia. A duplicação de uma ficha antiga sem markup orienta editar a
original primeiro. O markup `sub_receita` é uma seleção válida.

A migração `20261105134000_require_recipe_markup.sql` rejeita o pedido no RPC
antes de gravar qualquer linha (`22023`, detalhe `recipe_markup_required`). Ela
mantém a validação de propriedade do markup, as permissões, os limites e a
transação existentes. Não altera registros históricos nem transforma a coluna
em `NOT NULL`: a remoção de um markup ainda pode deixar fichas antigas sem
seleção; elas exigirão uma nova seleção no próximo salvamento completo.

Nas fichas históricas sem markup, a atualização de custo não substitui mais
`preco_venda`. Somente o tipo explícito `sub_receita` acompanha o custo. Preços
eventualmente alterados antes desta correção não são reconstruídos.

## Listagem compacta e carregamento de receitas (17/12/2026)

A listagem apresenta custo unitário, preço e lucro por unidade no mesmo eixo
do CMV. Cada receita tem um cartão individual, com custo total do lote,
rendimento, tempos, contagem e composição de custos sempre visíveis, sem expansão. O CMV máximo e o equilíbrio continuam na etapa Precificação.
Na lista, o CMV fica em vermelho quando ultrapassa a meta do markup; a indicação
distingue margem abaixo da meta de prejuízo. Sem preço, não há CMV calculável.
Nenhuma fórmula de preço, persistência ou política de acesso foi alterada.

O cache da lista é identificado por conta, filtros e página. A navegação para
Receitas antecipa a primeira leitura e o bundle; o editor antecipa seu bundle
quando o usuário aponta para Editar e mantém a leitura de dados ao clicar.
Eventos realtime de receitas/markups e configurações relevantes são agrupados
antes de invalidar o cache. O módulo de precificação e o recortador de imagem
são carregados quando utilizados. Os dados em atualização mantêm o aviso de
carregamento e a exportação continua bloqueada durante a leitura.

Reversão: reverter o commit de frontend; nenhuma migration ou mudança de dados.
