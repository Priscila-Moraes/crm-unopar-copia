# Melhorias Validadas do CRM para Reuso em Novos Clientes

Este documento registra melhorias feitas e validadas no CRM UNOPAR para servirem como base em proximos CRMs de clientes. A ideia e evitar refazer diagnosticos do zero: quando uma melhoria ja foi testada em operacao real, ela deve virar padrao ou checklist de implantacao.

## Contexto de origem

- Projeto de referencia: CRM UNOPAR / Zap CRM Universidade.
- Producao: https://zapcrm-universidade.vercel.app
- Repositorio: https://github.com/Priscila-Moraes/zapcrm-universidade
- Caso validado: monitoramento de atendimentos no WhatsApp para polos universitarios.
- Uso principal: auditoria, diagnostico de gargalos, movimentacao de funil e inteligencia gerencial.

## Principio operacional validado

O CRM nao deve ser tratado apenas como uma tela para ver conversas. Ele deve responder:

- o lead foi atendido?
- quanto tempo demorou?
- o atendimento evoluiu para interesse, valores, documentos, pagamento ou matricula?
- existe follow-up pendente?
- o vendedor deixou o lead parado?
- o problema esta no trafego, no atendimento, na proposta, no preco ou no fechamento?

Para clientes que ainda nao querem IA atendendo alunos/leads, o melhor caminho validado foi:

1. IA em modo auditoria/copiloto.
2. IA analisa conversa e audio.
3. IA gera memoria, resumo, score, etiquetas e inteligencia operacional.
4. IA move cards automaticamente somente com confianca suficiente.
5. Quando houver duvida, a IA sugere a etapa e a equipe confirma ou ignora.
6. Atendimento automatico por IA fica como fase futura.

## Ciclo completo de refinamento pos-varredura

Esta lista registra o conjunto completo de ajustes feitos depois da varredura/análise geral do CRM. Ela deve ser usada como referencia para reaplicar o mesmo nivel de maturidade em outros clientes.

### 1. Alinhamento de posicionamento e documentacao

O que foi ajustado:

- Registro do contexto real da UNOPAR: CRM para monitorar atendimento humano, nao para substituir vendedor no inicio.
- Registro do Supabase correto da UNOPAR para evitar confusao entre bancos de dados de outros clientes.
- Registro da proposta comercial, fase de diagnostico, expansao para 14 polos e papel do Gabriel/Priscila.
- Separacao entre documento especifico da UNOPAR e documentacao geral do CRM.

Por que importa:

- Evita misturar contexto de clientes diferentes.
- Facilita retomar o projeto dias depois sem depender de memoria informal.
- Ajuda a vender o CRM como diagnostico de gargalos, nao so como ferramenta para ver WhatsApp.

### 2. Maturidade do fluxo WhatsApp/IA no padrao Clara

O que foi ajustado:

- Painel lateral de inteligencia por conversa.
- Sugestoes persistidas de etapa.
- Inteligencia operacional por conversa.
- Memorias, etiquetas, resumo, score, follow-ups e pipeline no mesmo painel.
- Modos de IA: `copilot`, `auto_reply` e `disabled`.
- Modo auditoria silenciosa para analisar sem responder alunos.

Por que importa:

- A equipe entende rapidamente o contexto de uma conversa.
- A IA deixa de ser apenas um chat e vira uma camada operacional do CRM.
- O mesmo padrao pode ser usado em outros clientes que precisem auditar atendimento antes de automatizar.

### 3. Analise Gestora e relatorios

O que foi ajustado:

- Criacao da visao gestora em `/reports`.
- Indicadores por periodo, polo, curso, modalidade, objecoes, etapas e sinais de matricula.
- Filtro por periodo usando `last_message_at`, para evitar que conversa antiga reprocessada pareca conversa nova.
- Resiliencia da rota de relatorios para nao quebrar quando faltarem dados em alguma tabela.
- Cadastro de contatos internos para remover equipe/secretaria/gestores da analise.
- Agregacao corrigida para usar todas as conversas do periodo, nao apenas as mais recentes exibidas na tabela.
- Normalizacao de cursos, modalidades, objecoes e etiquetas para evitar leituras poluidas como "Interesse", frases longas ou categorias duplicadas.
- Leitura tambem da inteligencia operacional (`whatsapp_operational_intelligence`) para alinhar o relatorio com o painel lateral do WhatsApp.
- Etiquetas recorrentes passaram a ignorar marcadores tecnicos/contextuais como polo, WhatsApp, CRM, UNOPAR e auditoria, mantendo apenas sinais comerciais e de atendimento.
- Botao "Atualizar analise" passou a exibir estado de carregamento e horario da ultima atualizacao para deixar claro que a consulta foi executada, mesmo quando os numeros nao mudam.
- A tela tambem passou a ter filtro visual de seguranca para ocultar etiquetas tecnicas mesmo se algum dado antigo ainda vier da API.
- O filtro de etiquetas recorrentes tambem remove saudacoes, novos contatos, `greeting`, variacoes com underline/hifen e marcadores de local/polo, mantendo apenas sinais comerciais.
- Etiquetas de modalidade ou curso soltas, como `EAD` e `curso_teologia`, ficam fora de etiquetas recorrentes porque ja aparecem em secoes proprias. Variacoes comerciais como envio de documentos, transferencia/troca, aproveitamento de disciplinas, suporte academico e agendamento sao consolidadas em nomes gerenciais.
- A interface tambem consolida etiquetas antigas recebidas da API, agrupando variacoes como agendamento indisponivel/falha, suporte tecnico/problema tecnico, consulta de vagas e prioridade alta.
- Variacoes como `alta prioridade` e `prioridade alta` sao unificadas, enquanto etiquetas genericas como `engajamento` ficam fora da leitura gestora.
- As etiquetas automaticas `new lead` e `new_lead` ficam fora das etiquetas recorrentes porque indicam criacao tecnica de lead, nao comportamento comercial do aluno.
- A consulta do relatorio passou a filtrar o periodo direto no Supabase e buscar em lotes. Antes, a rota pegava apenas as ultimas 700 conversas e filtrava depois, o que podia fazer `14 dias` e `30 dias` parecerem iguais quando havia muito historico importado.
- A tabela de ultimos aprendizados passou a diferenciar conversa sem score calculado de score real `0/100`, exibindo `Sem score` quando ainda nao existe registro consolidado de lead score.
- A Analise Gestora ganhou filtro por polo/instancia de WhatsApp. A visao padrao continua consolidando todos os polos, mas agora e possivel selecionar um polo especifico para revisar conversas, score, cursos, objecoes, etapas, modalidades, etiquetas e ultimos aprendizados daquele atendimento.
- A API da Analise Gestora remove o sufixo tecnico `- WhatsApp` dos nomes de polo antes de consolidar rankings e ultimos aprendizados, mantendo a tela limpa em operacoes com muitos polos.
- A rota `/api/reports/enrollment-intelligence` deixou de consultar tabelas de inteligencia usando `.in('conversation_id', conversationIds)` quando havia milhares de conversas no periodo. Scores, memorias, resumos, etiquetas e inteligencia operacional agora sao buscados por `organization_id` e filtrados em memoria pelo conjunto de conversas do periodo/polo. Isso evita o limite de URL do PostgREST e tambem evita a falha silenciosa observada em producao com `whatsapp_conversations!inner`.

Por que importa:

- Gera argumento comercial para mostrar gargalos reais ao cliente.
- Evita que conversa interna contamine a leitura de atendimento.
- Ajuda a provar se o problema esta no lead, atendimento, follow-up ou fechamento.
- Mantem a visao gestora coerente com o que a I.A. ja detecta conversa por conversa.
- Ajuda a separar problema de trafego de problema de atendimento, mostrando o que acontece depois que o lead chega no WhatsApp.
- Mantem os filtros por periodo confiaveis mesmo quando o WhatsApp ja tem muitas conversas sincronizadas.
- Evita interpretar conversa ainda nao pontuada como lead frio ou sem valor comercial.
- Permite comparar a operacao por polo, mostrando para a gestao onde cada unidade esta respondendo bem, deixando lead parado ou perdendo oportunidade.

### 4. Dashboard e linguagem operacional

O que foi ajustado:

- Termos genericos foram adaptados para captacao/matricula.
- Dashboard passou a falar de atendimentos, matriculas, leads parados e interesse ate matricula.
- Métricas diarias foram clarificadas para o contexto de atendimento, nao so vendas genericas.
- Grafico do funil foi ajustado para nao cortar nomes longos das etapas.
- A Visao Geral ganhou filtro por polo/instancia de WhatsApp para a leitura diaria de conversas e novos leads, mantendo mensagens totais consolidadas quando a tabela nao tem `instance_id`.
- Cards financeiros que ficavam zerados em operacoes sem valor registrado no CRM foram removidos ou trocados por indicador operacional; no UNOPAR, "Receita (Matriculas)" saiu da grade e "Mensalidade Media" virou "Leads Quentes".
- O modal "Alertas de Pipeline" deixou de exibir secoes e subtitulos genericos de CRM, como "Prontos para Fechar", valor do deal e probabilidade. A leitura passou a focar em leads parados e em retomadas de WhatsApp.
- A secao "Sem Proximo Passo" foi mantida como indicador numerico, sem lista de nomes quando ainda nao ha filtro operacional por polo.

Por que importa:

- O CRM fica compreensivel para o cliente sem precisar de explicacao tecnica.
- O gestor visualiza a operacao com linguagem do negocio dele.
- Em operacoes multi-polo, o gestor consegue alternar rapidamente entre visao consolidada e leitura por WhatsApp sem depender da Analise Gestora.
- Reduz ruido visual de campos que a equipe nao preenche e deixa o modal mais util para acao imediata.

### 4.1 Tarefas e historico por polo

O que foi ajustado:

- A antiga Caixa de Entrada passou a funcionar como "Tarefas e historico".
- A tela ganhou filtro por instancia/WhatsApp para operar em "Todos os polos" ou em um polo especifico.
- Os cards de pendentes, tarefas de hoje, atrasadas e historico automatico respeitam o polo selecionado.
- Leads parados, oportunidades, sugestoes e movimentacoes automaticas tambem passam a ser calculados dentro do escopo do polo.
- A interface mostra o escopo atual para evitar confusao quando varios WhatsApps estiverem conectados.
- As sugestoes ficaram mais operacionais:
  - Criar retomada para lead parado.
  - Retomar para lead sem retorno.
  - Acompanhar matricula para oportunidade de matricula.
- Ao aplicar uma sugestao, o CRM cria uma tarefa de acompanhamento, em vez de apenas registrar um historico generico.
- Os cards da visao geral passaram a funcionar como filtros reais da lista de conversas: `Atrasados`, `Hoje`, `Sugestoes criticas` e `Pendencias`.
- O filtro ativo pode ser removido com novo clique e usa criterios de operacao por WhatsApp: lead com contato criado parado ha mais de 24h, conversas movimentadas hoje, risco alto/score abaixo de 30, ou lead sem mensagem recebida nas ultimas 48h.
- A lista filtrada leva o gestor direto para a conversa do WhatsApp no polo correto, sem misturar com a lista generica de atividades.

Por que importa:

- Em operacoes com varios polos, a gestao consegue ver pendencias por unidade sem misturar conversas de Saquarema, Marica, Teresopolis ou outros WhatsApps.
- Ajuda Gabriel/gestao a priorizar follow-up manual onde a I.A. detectou risco.
- Mantem uma visao consolidada em "Todos os polos", mas permite entrar no detalhe de cada polo quando necessario.
- Evita que os cards da visao geral parecam acionaveis mas exibam sempre a mesma lista, que era o comportamento anterior.
- Esse padrao deve ser reaproveitado em outros CRMs com multiplos WhatsApps.

### 5. Candidatos enriquecidos por WhatsApp/IA

O que foi ajustado:

- A lista de candidatos deixou de depender apenas do estagio generico do contato.
- Cada candidato pode ser enriquecido com conversa de WhatsApp, polo/instancia, etapa de pipeline detectada, curso/modalidade, lead score e temperatura.
- Foram adicionados filtros por polo e por temperatura, preparando o CRM para operacoes com varios WhatsApps.
- Contatos internos cadastrados para auditoria, alem de padroes como secretaria, vendedor, comercial e gestor, sao ocultados da lista de candidatos.
- A linha do candidato ganhou atalho para abrir a conversa vinculada no WhatsApp do CRM.
- Foi criado o backfill `POST /api/whatsapp/conversations/backfill-contacts` para transformar conversas historicas/importadas em contatos quando o webhook de mensagem nova nao passou por elas. A rotina exige conversa sem `contact_id`, nao-grupo, telefone preenchido e pelo menos uma mensagem recebida do lead (`from_me = false`) antes de criar ou vincular contato.

Por que importa:

- O gestor consegue diferenciar aluno real de contato interno.
- A tela passa a mostrar onde o candidato esta no processo de matricula sem precisar abrir o Kanban primeiro.
- Em operacoes com muitos polos, fica mais facil filtrar por unidade e priorizar leads quentes.
- O mesmo padrao pode ser reaplicado em outros CRMs que usam WhatsApp como origem principal dos contatos.
- Conversas importadas por `sync_chats` deixam de ficar invisiveis para Candidatos, Kanban e relatorios quando representam alunos reais.

### 5.1 Kanban de captacao para B2C

O que foi ajustado:

- Cards do Kanban deixam de exibir valor quando `value = 0`, evitando a leitura falsa de receita perdida.
- O campo de empresa fica oculto quando nao ha empresa real vinculada, removendo o ruido "Sem empresa" em operacoes B2C.
- O prefixo tecnico `WhatsApp - ` fica oculto apenas na interface do card; o dado original continua preservado.
- A barra superior do Kanban passou a usar linguagem de leads: `Filtrar leads`, `Meus Leads` e `Novo Lead`.
- O modal de detalhes do lead segue o mesmo padrao: oculta valor zerado, probabilidade `0%` e empresa vazia, remove a aba `Produtos` e elimina o botao `Escrever Email` para manter a acao focada em WhatsApp.

Por que importa:

- Em CRMs de captacao educacional, o aluno e o objeto principal; empresa, valor e probabilidade de CRM B2B poluem a leitura.
- O quadro fica mais rapido de escanear para Gabriel/gestao, sem alterar estrutura de dados nem automacoes existentes.

### 6. Auditoria de polos

O que foi ajustado:

- Tela de auditoria passou a usar quantidade real de polos conectados.
- Estado vazio passou a explicar quando ainda nao ha instancia conectada.
- Auditoria passou a usar a IA configurada no cliente, nao um provedor fixo antigo.
- Prompt ajustado para EAD/Semipresencial e gargalos de matricula.
- Foram adicionados controles operacionais para rodar auditoria e acompanhar diagnosticos reais.
- A tabela "Saúde dos polos" em `/audits` passou a ser acionável: clicar em uma linha seleciona o polo no detalhe lateral, com suporte a teclado.
- A mesma tabela passou a exibir alertas visuais por polo para status desconectado, ausência de atividade recente, ausência de auditoria e baixa captação de contatos.
- Dívida técnica registrada para saneamento futuro: revisar a contagem de mensagens em `lib/evolution/instanceHealth.ts`, que ainda usa join embarcado `whatsapp_conversations!inner`, padrão que já falhou silenciosamente em outro relatório.
- Relatorio de auditoria refinado para leitura executiva:
  - diagnostico quebrado em blocos menores;
  - oportunidades de conversao destacadas;
  - plano de acao em checklist;
  - historico com status, variacao de score e mensagens analisadas;
  - prompt exigindo evidencias e acoes menos genericas.
- Historico recente passou a ser clicavel, abrindo o relatorio completo da auditoria antiga em modal.
- Auditoria semanal automatica passou a gerar uma fotografia da operacao por polo, sem depender do clique manual.
- A rotina semanal roda pela Vercel em `/api/admin/audit/weekly`, mas cria no maximo uma auditoria por polo conectado na semana corrente.
- O botao manual continua disponivel para reprocessar quando houver uma mudanca importante ou necessidade de diagnostico imediato.
- A lateral de polos passou a diferenciar "nenhuma instancia cadastrada" de "instancias cadastradas, mas desconectadas", evitando a impressao de que o polo sumiu quando o WhatsApp apenas ficou offline.
- O titulo da lista lateral deixou de usar lupa decorativa e ganhou atalho "Gerenciar WhatsApps", deixando claro que novos polos/instancias sao criados ou reconectados na tela de WhatsApp, nao dentro da auditoria.
- A tela passou a ter uma seção de saude operacional no topo, antes da lista de auditorias, alimentada por `GET /api/whatsapp/instances/health`.
- Essa seção resume por polo: status conectado/desconectado, conversas, mensagens, contatos criados, ultima mensagem e ultima auditoria.
- Os nomes dos polos em `/audits` passaram a ocultar o sufixo tecnico `- WhatsApp`, mantendo a leitura limpa em tabelas, lateral, relatorio individual e historico.
- A escala operacional foi ajustada para `Saudável` apenas com nota >= 85, `Regular` >= 70, `Atenção` >= 40 e `Auditoria crítica` abaixo de 40.
- A coluna de alertas tambem sinaliza auditorias abaixo de 85, e o card do relatorio trocou `Potencial de matrícula` por `Risco de perda` para orientar a acao gerencial.

Por que importa:

- A tela deixa de parecer decorativa e vira ferramenta de gestao.
- O diagnostico por polo ajuda a comparar operacoes e mostrar onde cada unidade perde matricula.
- A gestao consegue bater o olho e saber o que precisa cobrar do atendimento no dia seguinte.
- O historico deixa de ser apenas uma lista de notas e passa a mostrar se a operacao melhorou ou piorou com base na analise completa de cada semana.
- O gestor entende rapidamente se precisa conectar/reconectar o WhatsApp antes de esperar novas auditorias.
- O gestor consegue identificar rapidamente polos sem mensagem recente, com baixo volume de contatos criados ou sem auditoria atual.
- Reduz confusao operacional: a auditoria consulta e compara polos; a tela de WhatsApp gerencia conexao e criacao de instancias.

### 7. Conexao WhatsApp e QR Code

O que foi ajustado:

- Correção de instancia criada com token pendente.
- Link publico `/scan/[instance_id]` mantido sem login.
- Fluxo de conexao validado com Saquarema.
- Mensagens reais passaram a entrar no CRM depois da conexao.

Por que importa:

- O cliente/polo consegue conectar sem acessar o CRM.
- O processo de onboarding de novos numeros fica simples para expandir para varios polos ou clientes.

### 8. Transcricao de audios e midias

O que foi ajustado:

- Transcricao de audio com OpenAI/Whisper.
- Diferenciacao entre audio do aluno e audio do vendedor.
- Botao para transcrever pendentes por instancia.
- Processamento em lotes para evitar timeout da Vercel.
- Mensagem clara quando a midia e antiga/indisponivel na Evolution.
- Ignorar historico importado antigo para nao ficar preso em falhas irrecuperaveis.
- Proxy interno para carregar imagens/midias do WhatsApp.

Por que importa:

- A IA passa a entender conversas em audio, que sao comuns no WhatsApp.
- Auditoria, resumo, score e movimentacao de cards passam a considerar o que foi falado em audio.
- O CRM nao fica travado tentando processar midia antiga que nao existe mais.

### 9. Movimentacao de cards e sugestoes

O que foi ajustado:

- Sugestoes de etapa com `Mover card` e `Ignorar`.
- Correcao de acoes que falhavam com `Profile not found`.
- Compatibilidade entre schemas diferentes de clientes.
- Regra de auto-move mais sensivel para `Atendimento Iniciado`.
- Regra conservadora para etapas sensiveis.

Por que importa:

- A IA pode manter o Kanban atualizado sem o vendedor operar o CRM.
- A equipe continua tendo controle quando a IA nao tem certeza.
- O ajuste ficou reutilizavel em outros CRMs, inclusive com schemas diferentes.

### 10. Lead Score e leitura comercial

O que foi ajustado:

- Recalibracao do score por etapa.
- `100/100` deixou de aparecer para lead apenas interessado/negociando.
- Scores antigos foram recalibrados na base da UNOPAR.
- Intents especificos de captacao universitaria foram adicionados para reconhecer pedido de informacoes, curso/area de interesse e modalidade (`info_request`, `course_inquiry`, `modality_inquiry`).
- Termos como mensalidade, valor do curso, bolsa e financiamento reforcam o intent de preco/condicao.
- A temperatura `Morno` passou a iniciar em `25/100`, mais adequada para leads educacionais que costumam comecar frios, mas ja sinalizam interesse ao perguntar curso ou modalidade.
- O prompt da inteligencia passou a orientar chaves de memoria em portugues natural, evitando registros roboticos que prejudicam a leitura do gestor.

Por que importa:

- Evita falsa impressao de que um lead em negociacao ja esta fechado.
- Ajuda o gestor a priorizar sem distorcer a realidade do funil.
- Evita que leads bons aparecam como `Frio` apenas porque a conversa usa linguagem de educacao, nao linguagem generica de venda.
- Deixa memoria e score mais proximos da forma como Gabriel avalia uma conversa real.

### 11. Validacao em producao

O que foi validado:

- Saquarema conectado e recebendo conversas reais.
- Conversas, audios e imagens aparecendo no WhatsApp do CRM.
- Transcricoes aparecendo abaixo do player.
- Inteligencia operacional extraindo curso, modalidade, valor, documentos e sinais de matricula.
- Sugestoes de etapa aparecendo na lateral.
- Score recalibrado sem deixar lead nao-fechado como `100/100`.
- Deploys publicados na Vercel com status `Ready`.

## Melhorias implementadas e validadas

### 1. QR Code publico para conectar WhatsApp

Problema encontrado:

- A instancia era criada na Evolution, mas o CRM podia salvar `instance_token` como `pending`.
- Isso causava erro ao gerar QR Code, normalmente com resposta `401 Unauthorized` da Evolution.

Melhoria:

- A criacao de instancia passou a aceitar o token real retornado pela Evolution.
- O fluxo publico `/scan/[instance_id]` foi mantido sem exigir login do cliente.
- Instancias ja criadas com token incorreto podem ser reparadas buscando a instancia na Evolution e atualizando o token no Supabase.

Checklist para novos clientes:

1. Criar a instancia no CRM.
2. Abrir o link publico `/scan/[instance_id]`.
3. Confirmar que o QR Code aparece.
4. Escanear com o WhatsApp do cliente.
5. Confirmar status `connected`.
6. Confirmar chegada de conversas reais.

### 2. IA em modo auditoria, nao atendimento automatico

Configuracao recomendada para fase inicial:

- `reply_mode = copilot`
- `monitor_only = true`
- `stage_move_mode = auto_move`
- follow-ups automaticos desligados quando o cliente ainda nao quer IA respondendo.

Resultado esperado:

- A IA entende a conversa e organiza o CRM.
- A IA nao envia mensagem para o lead/aluno.
- A equipe pode acompanhar o que esta acontecendo sem depender do vendedor mover card manualmente.

Refinamento de interface validado:

- A tela do Agente I.A. deve deixar explicito quando esta em modo auditoria.
- O topo deve informar que a I.A. analisa conversas, audios, memorias, score, etiquetas e Kanban, mas nao envia mensagens.
- Campos de atendimento automatico, como saudacao, horario, delay, limite de mensagens e transferencia, devem ficar ocultos ou rebaixados quando `reply_mode = copilot`.
- O campo `Papel` deve aceitar texto maior sem cortar a descricao do agente.
- Evitar repetir o mesmo aviso de auditoria duas vezes na tela; manter um aviso principal no topo e, se necessario, apenas um alerta pequeno quando o processamento da I.A. estiver desligado.
- Em modo auditoria, textos com cara de atendimento automatico devem ser renomeados. Exemplo: `Pausa inteligente` virou `Detectar pedido de humano / insatisfação`.
- O bloco principal deve diferenciar claramente:
  - `Auditoria/copiloto`: analisa e move/sugere cards sem responder.
  - `Resposta automática`: modo futuro para responder pelo WhatsApp.
  - `Desligada`: nao analisa nem responde.

### 3. Painel lateral de inteligencia no WhatsApp

Melhoria validada:

- Painel lateral no padrao Clara, adaptado para UNOPAR.
- Mostra proxima etapa sugerida.
- Mostra inteligencia operacional da conversa.
- Mostra lead score, etiquetas, memoria, follow-ups e resumo.
- Nomes de instancia no WhatsApp ocultam `- WhatsApp`, o perfil operacional usa `Perfil do lead`, o estagio do Lead Score aparece em portugues e memorias tecnicas como `primeiro_contato_pedido_informacoes` sao exibidas em linguagem humana.

Beneficio:

- O gestor entende rapidamente o que esta acontecendo na conversa sem precisar ler tudo manualmente.
- A conversa vira diagnostico, nao apenas historico.

### 4. Sugestoes de etapa com Mover card e Ignorar

Problema encontrado:

- Em alguns clientes, os botoes `Mover card` e `Ignorar` falhavam com `Profile not found`.
- A causa era diferenca de schema entre clientes, especialmente ausencia de campos como `profiles.client_board_id`.

Melhoria:

- As acoes de sugestao deixaram de depender de um perfil com schema especifico.
- O fluxo ficou compativel entre clientes com schemas ligeiramente diferentes.
- O botao `Ignorar` deve remover a sugestao da tela.
- O botao `Mover card` deve mover o negocio quando houver contato/card vinculado.

Checklist para replicar:

1. Abrir conversa com sugestao pendente.
2. Clicar em `Ignorar`.
3. Confirmar que a sugestao desaparece.
4. Abrir outra conversa com sugestao.
5. Clicar em `Mover card`.
6. Confirmar que o card muda de etapa no Kanban.

### 5. Regra de movimentacao automatica por confianca

Regra validada:

- A referencia operacional atual para movimento automatico e `0.60`, porque o threshold anterior `0.85` ficou inatingivel na operacao real e travava leads em `Lead Novo`.
- `Atendimento Iniciado` pode mover automaticamente a partir de `0.45`, porque e uma etapa inicial e de baixo risco.
- A tela de configuracao da I.A. do WhatsApp permite ajustar "Confiança mínima para mover stage" entre `0.40` e `0.95`, em passos de `0.05`, apenas quando `stage_move_mode = auto_move`.

Motivo:

- Se a IA detecta claramente que um humano iniciou o atendimento, nao faz sentido deixar o card preso em `Lead Novo`.
- Para etapas como valores, documentos, pagamento, matricula ou perdido, a IA ainda deve respeitar a confianca minima configurada antes de mover automaticamente.

Checklist:

1. Verificar se conversas novas saem de `Lead Novo` quando houver atendimento humano.
2. Confirmar que etapas avancadas aparecem como sugestao quando a confianca nao for alta.
3. Confirmar que a IA nao move para etapas sensiveis com baixa confianca.

### 6. Transcricao de audios do WhatsApp

Problema encontrado:

- Sem transcricao, a IA nao entendia audios enviados por aluno ou vendedor.
- Isso prejudicava memoria, resumo, score, auditoria e movimentacao do funil.

Melhoria:

- Audio do aluno e salvo como `[Áudio transcrito - Aluno]`.
- Audio do vendedor e salvo como `[Áudio transcrito - Vendedor]`.
- O CRM usa OpenAI/Whisper para transcrever.
- O fluxo nao depende de Gemini quando o cliente esta em OpenAI.
- A interface mostra a transcricao abaixo do player.
- Audios indisponiveis ficam visiveis como falha, sem esconder o problema.

Observacao importante:

- Audios antigos podem falhar porque a Evolution/WhatsApp nao consegue mais baixar a midia original.
- Isso nao significa erro da IA. Significa midia antiga ou indisponivel.
- Para evitar ficar travado, a rotina ignora historico antigo importado e prioriza audios recentes.

Checklist:

1. Enviar audio como lead/aluno.
2. Confirmar que aparece player + transcricao.
3. Enviar audio como vendedor.
4. Confirmar que aparece como fala do vendedor.
5. Confirmar que a lateral de inteligencia usa o conteudo do audio.
6. Rodar `Transcrever pendentes` apenas enquanto houver audios recentes processaveis.

### 7. Renderizacao de midias/imagens

Problema encontrado:

- Algumas imagens apareciam quebradas na conversa.

Melhoria:

- Midias do WhatsApp passaram a ser servidas via proxy interno.
- Isso evita depender diretamente de URL temporaria/privada da Evolution na interface.

Checklist:

1. Abrir conversa com imagem recebida.
2. Confirmar que a imagem carrega.
3. Confirmar que nao aparece apenas icone quebrado/alt text.

### 8. PDFs e documentos do WhatsApp

Problema encontrado:

- Alguns leads enviam PDFs com diploma, comprovante, boleto, contrato, documentos pessoais ou informacoes de matricula.
- Sem leitura do PDF, a IA enxergava apenas o nome do arquivo e podia perder sinais importantes para score, memoria, funil e auditoria.

Melhoria:

- PDFs passam a ter pre-visualizacao dentro da conversa.
- O CRM exibe botao para abrir o documento em nova aba.
- O botao `Analisar PDF` baixa o arquivo pela Evolution e envia para a OpenAI usando a chave/modelo da organizacao.
- A resposta fica salva no corpo da mensagem como `[PDF analisado - Aluno]` ou `[PDF analisado - Vendedor]`.
- Se o PDF nao puder ser baixado/analisado, a mensagem fica marcada como `[PDF não analisado]`.
- A IA passa a considerar esse conteudo para memoria, resumo, lead score, etiquetas, sugestoes e movimentacao do Kanban.

Checklist:

1. Abrir conversa com PDF recebido.
2. Confirmar que aparece a pre-visualizacao.
3. Clicar em `Analisar PDF`.
4. Confirmar que o texto analisado aparece abaixo do documento.
5. Confirmar que a lateral de inteligencia passa a refletir o conteudo do PDF.

### 9. Mensagem inicial de campanha/trafego pago

Contexto validado:

- Em campanhas de WhatsApp, o lead pode chegar com uma mensagem pre-preenchida, como:
  - "Ola! Quero informacoes sobre os cursos de saude em Saquarema. 😊"
  - "Ola! Tenho interesse e queria mais informacoes, por favor."
- O lead tambem pode apagar ou alterar essa mensagem, entao ela e um indicio forte, mas nao e obrigatoria.

Melhoria:

- A IA deve tratar esse texto como sinal provavel de origem em trafego pago.
- A expressao "cursos de saude" deve ser lida como area de interesse, nao como curso especifico.
- O polo citado na mensagem, como Saquarema, pode alimentar o perfil do lead.
- Esse padrao ajuda a separar resultado de campanha de conversa avulsa/suporte e fortalece a analise de gargalo entre trafego e atendimento.

Checklist:

1. Verificar se mensagens de campanha nao viram curso incorreto.
2. Confirmar que `Saquarema` aparece como polo quando estiver no texto.
3. Confirmar que `Saude` aparece como area de interesse quando a frase mencionar cursos de saude.
4. Usar esse sinal em relatorios apenas como "origem provavel", nunca como certeza absoluta.

### 10. Lead Score calibrado por etapa

Problema encontrado:

- Um lead podia chegar a `100/100 On Fire` apenas por demonstrar muito interesse, mesmo ainda negociando valor/desconto.
- Em captacao educacional, leads que perguntam curso, modalidade, mensalidade ou disponibilidade podem converter bem, mas esses sinais ficavam subpontuados quando o motor reconhecia apenas intents comerciais genericos.

Melhoria:

- O score agora e limitado pela etapa de compra.
- `100/100` fica reservado para fechamento real/matricula concluida.
- Etapas intermediarias podem ser quentes, mas nao devem parecer matricula certa.
- Foram adicionados patterns para `info_request`, `course_inquiry` e `modality_inquiry`.
- O intent de preco passou a reconhecer mensalidade, valor do curso, bolsa de estudos e financiamento.
- A temperatura `Morno` passou de `>= 35` para `>= 25`, deixando claro que pedido de curso/modalidade ja e sinal de interesse.
- A mudanca de temperatura afeta novas analises e recalculos futuros; bases ja em uso precisam de backfill se quiserem reclassificar historico.

Regra de referencia:

- `awareness`: ate 35
- `interest`: ate 65
- `consideration`: ate 80
- `decision`: ate 90
- `negotiation`: ate 95
- `closed_won`: ate 100
- `closed_lost`: ate 20

Beneficio:

- O gestor nao se engana achando que um lead em negociacao ja esta fechado.
- O score fica mais coerente com a etapa real do funil.

Checklist:

1. Verificar conversa com interesse forte, mas sem matricula.
2. Confirmar que nao aparece `100/100`.
3. Confirmar que fechamento real pode chegar a `100/100`.
4. Recalibrar scores antigos quando aplicar em bases ja em uso.
5. Confirmar que pedido de informacoes sobre curso/modalidade nao fica como `Frio` quando houver score recalculado apos a nova calibracao.

### 11. Auditoria de polos / operacao

Melhoria validada:

- A auditoria deve mostrar diagnostico por polo/instancia.
- Deve considerar gargalos, pontos positivos e plano de acao.
- Deve excluir contatos internos quando cadastrados.
- Deve usar a IA configurada no cliente, nao um provedor fixo antigo.

Checklist:

1. Conectar WhatsApp do polo/cliente.
2. Aguardar historico suficiente.
3. Rodar auditoria.
4. Confirmar se o relatorio traz gargalos reais.
5. Cadastrar contatos internos para nao poluir a analise.
6. Confirmar que o historico recente abre a auditoria antiga ao clicar.
7. Configurar auditoria semanal automatica para criar historico comparavel por polo.
8. Usar auditoria manual apenas para reavaliacoes pontuais fora do ciclo semanal.

## Padrao recomendado para novos clientes

Ao implantar um novo CRM com WhatsApp e IA:

1. Confirmar se o cliente quer IA atendendo ou apenas monitorando.
2. Se for fase inicial, usar modo auditoria/copiloto.
3. Criar funil adaptado ao negocio real do cliente.
4. Configurar campos personalizados e tags antes de conectar muitos numeros.
5. Conectar um WhatsApp piloto.
6. Validar QR Code, chegada de mensagens, midias e audios.
7. Validar painel lateral de inteligencia.
8. Validar movimentacao de cards.
9. Rodar auditoria com conversas reais.
10. Validar PDFs/documentos quando o atendimento usa comprovantes, boletos, contratos ou arquivos de matricula.
11. Mapear mensagens iniciais de campanha para a IA reconhecer origem provavel do trafego sem confundir area com curso.
12. Ativar historico clicavel e auditoria semanal automatica para acompanhar evolucao por unidade.
13. So depois expandir para todos os numeros/unidades.

## Validacoes tecnicas antes de publicar

Sempre rodar:

```bash
npm run lint
npm run typecheck
npm run build
```

Depois de publicar:

1. Confirmar deploy `Ready` na Vercel.
2. Abrir a URL de producao.
3. Testar uma conversa real.
4. Testar uma midia/imagem.
5. Testar um audio.
6. Testar `Mover card` e `Ignorar`.
7. Conferir se nao aparecem erros como `Profile not found`.

## Itens que devem virar padrao do produto

- Link publico de QR Code sem login para o cliente conectar WhatsApp.
- IA em modo auditoria/copiloto como configuracao inicial segura.
- Painel lateral de inteligencia por conversa.
- Sugestao de etapa persistida com `Mover card` e `Ignorar`.
- Auto-move conservador para etapas sensiveis.
- Auto-move mais sensivel para etapa inicial de atendimento.
- Transcricao de audio do lead e do vendedor.
- Proxy interno para midias.
- Lead Score calibrado por etapa.
- Historico clicavel de auditorias por polo.
- Auditoria semanal automatica para formar linha do tempo de melhoria/piora.
- Documentacao especifica por cliente com contexto, funil, campos, tags, proposta e pendencias.
