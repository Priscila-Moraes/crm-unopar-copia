# CRM UNOPAR - Registro de Implantacao do Piloto

Este documento registra as configuracoes e ajustes feitos no projeto `zapcrm-universidade` para o piloto de monitoramento dos atendimentos dos polos UNOPAR.

## Regra de documentacao automatica do projeto

Toda mudanca relevante feita neste CRM deve ser registrada neste documento automaticamente.

O agente tecnico nao deve esperar um pedido separado de Priscila para documentar. Se durante uma analise, correcao, consulta de producao, ajuste de codigo, configuracao de Supabase/Vercel/WhatsApp/I.A. ou decisao operacional surgir algo importante para o estado real do CRM UNOPAR, o registro neste documento faz parte da entrega.

Entram nessa regra:

- ajustes em producao, Supabase, Vercel, Evolution API, WhatsApp ou I.A.;
- diagnosticos operacionais, como contagens de instancias, mensagens, audios, contatos, deals e auditorias;
- correcoes de seguranca operacional, como modo auditoria, follow-ups, `monitor_only`, contatos internos e filtros por polo;
- mudancas em telas, rotas, prompts, automacoes, relatorios, candidatos, tarefas, historico e auditorias;
- decisoes importantes sobre o que foi feito, o que ficou pendente e o motivo.

O objetivo e manter uma fonte de verdade viva para que Priscila, Gabriel e qualquer agente tecnico entendam rapidamente o estado real do CRM UNOPAR antes de mexer em producao.

Se houver uma mudanca pequena demais para merecer secao propria, ela deve entrar como nota dentro da secao mais proxima. Se a mudanca afetar operacao, producao, dados, IA, WhatsApp, auditoria, relatorios ou escala dos polos, ela deve ser documentada no mesmo ciclo da alteracao.

## Contexto do piloto

- Cliente/projeto: CRM Unopar / Zap CRM Universidade.
- URL de producao: https://zapcrm-universidade.vercel.app/dashboard
- Repositorio GitHub: https://github.com/Priscila-Moraes/zapcrm-universidade
- Conta/e-mail do Supabase onde esta o banco de dados da UNOPAR: pryscyllamoraes@icloud.com
- Objetivo: monitorar o atendimento humano dos vendedores no WhatsApp, identificar gargalos de conversao e apoiar a gestao no aumento de matriculas.
- IA no primeiro momento: analise, auditoria e apoio gerencial. A IA nao fara atendimento automatico aos alunos no inicio do piloto.
- Usuarios previstos no inicio: Priscila como dona/gestora do CRM e Gabriel como gestor dos polos. Vendedores nao terao acesso ao CRM no piloto inicial.
- Polo piloto conectado: Saquarema - WhatsApp.
- Expansao prevista: conectar os 14 WhatsApps dos polos para comparar desempenho, gargalos e oportunidades por polo.
- Proposta comercial inicial: R$ 2.500/mes por 60 dias para a fase de diagnostico, auditoria, relatorios, suporte e manutencao basica.
- Observacao operacional: os numeros dos polos recebem leads de campanhas, alunos atuais, duvidas gerais e conversas administrativas. A IA deve ajudar a separar o que e oportunidade de matricula, duvida operacional ou contato interno.

## Funil / Board configurado

Board principal:

- Nome: Kanban de Monitoramento Gerencial de Atendimentos da UNOPAR
- Objetivo: Identificar gargalos e aumentar a taxa de matricula
- KPI principal: Conversao de leads em matriculas por polo, vendedor e campanha
- Entrada: Entrada de um novo lead no WhatsApp do polo para acompanhamento do atendimento ate a matricula.
- Agente: Analista de Atendimento
- Papel do agente: Monitorar conversas e identificar gargalos

Etapas do Kanban:

1. Lead Novo
2. Atendimento Iniciado
3. Sem Resposta do Lead
4. Interesse Identificado
5. Modalidade Definida
6. Curso Definido
7. Valores/Condições Enviados
8. Dados/Documentos Solicitados
9. Inscrição em Andamento
10. Pagamento/Contrato Pendente
11. Matrícula Efetivada
12. Perdido / Não Avançou

Configuracoes de ganho/perda:

- Estagio ganho: Matrícula Efetivada
- Estagio perdido: Perdido / Não Avançou
- Ao ganhar, enviar para: Nenhum (Finalizar aqui)
- Produto padrao: Nenhum
- Gerencia contatos no estagio: Nenhum (board generico)

Implementacao no codigo:

- Em 16/05/2026, `lib/tenant/officialBlueprints.ts` deixou de retornar o blueprint antigo de restaurante FullHouse e passou a retornar sempre o blueprint oficial UNOPAR, independentemente do `templateId` recebido.
- O blueprint oficial contem apenas o board "Kanban de Monitoramento Gerencial de Atendimentos da UNOPAR", com as 12 etapas acima na ordem operacional.
- As cores das etapas no codigo sao: `bg-blue-500`, `bg-green-500`, `bg-yellow-500`, `bg-indigo-500`, `bg-purple-500`, `bg-orange-500`, `bg-teal-500`, `bg-indigo-500`, `bg-pink-500`, `bg-red-500`, `bg-green-500` e `bg-yellow-500`.
- `Matrícula Efetivada` fica marcada como etapa ganha (`isWon: true`) e `Perdido / Não Avançou` como etapa perdida (`isLost: true`).
- Em 16/05/2026, o Kanban de Captacao foi limpo para a operacao UNOPAR: cards deixam de exibir valor `$0`, deixam de mostrar `Sem empresa`, removem o prefixo visual `WhatsApp - ` do titulo e a barra superior passou a usar linguagem de leads (`Filtrar leads`, `Meus Leads`, `Novo Lead`).
- O dado original do titulo e o campo `value` continuam preservados no banco; a mudanca e apenas de apresentacao para reduzir ruido visual.
- Em 16/05/2026, o modal de detalhes do lead tambem foi adaptado para UNOPAR: o titulo oculta o prefixo visual `WhatsApp - `, valores zerados e probabilidade `0%` nao aparecem, a secao de empresa vazia fica oculta, a aba `Produtos` foi removida e o botao `Escrever Email` saiu da area de IA porque o atendimento operacional e 100% WhatsApp.

## Campos personalizados criados

Campos usados para qualificar e analisar os leads:

- Polo: SELECT com as 14 opcoes oficiais — Araruama, Cabo Frio, Rio das Ostras, Guapimirim, Saquarema, Nova Friburgo, Sao Pedro da Aldeia, Teresopolis, Itaborai, Petropolis, Cachoeiras de Macacu, Macae, Tres Rios, Marica. Atualizado em 16/05/2026 para refletir todos os 14 polos da UNOPAR (antes tinha apenas 3 opcoes incompletas).
- Vendedor Responsavel: texto.
- Curso de Interesse: texto.
- Modalidade: SELECT com EAD e Semipresencial.
- Motivo de Perda: SELECT com 8 opcoes para analise posterior.
- Valor ofertado: numero — registra o valor de bolsa ou mensalidade apresentado na negociacao.
- Previsao de inicio: DATE — permite filtrar por periodo de inicio previsto (tipo corrigido de TEXT para DATE em 16/05/2026).
- Status da documentacao: SELECT com 5 opcoes para rastrear a fase de envio de documentos ate a matricula.

Campos que nao foram criados no primeiro momento:

- Campanha de Origem: deixar para quando houver integracao automatica com Meta/n8n/API. Evitar preenchimento manual se a origem ja estiver segmentada por polo/conta de anuncios.
- Observacao do Atendimento: nao criar agora, porque os vendedores nao vao operar o CRM. A analise deve vir da integracao das conversas do WhatsApp.

## Tags criadas

Tags para classificacao operacional (estado atual em 16/05/2026):

- Sem resposta
- Lead quente
- Aguardando documentos
- Aguardando pagamento
- Retomar depois
- Duvida EAD
- Duvida Semipresencial
- Preco/Condicao
- Lead frio
- Pediu desconto
- Comparou concorrente

## Ajustes de interface feitos

### Visao Geral

Textos ajustados para o contexto de captacao de alunos:

- Subtitulo: Monitoramento dos atendimentos, matriculas e gargalos por polo.
- Candidatos Frios -> Leads Parados
- Interessados & Matriculados -> Interesse ate Matricula
- Candidatos em Follow Up -> Leads em Follow-up
- Texto do status do funil: Distribuicao entre leads que continuam avancando e os que estao parados no atendimento.
- Em 16/05/2026, a Visao Geral ganhou seletor de polo/WhatsApp ao lado do filtro de data. As metricas de conversas ativas e novos leads WhatsApp passam a respeitar o polo selecionado; interacoes em mensagens continuam consolidadas porque `whatsapp_messages` nao possui `instance_id` direto.
- Em 17/05/2026, o seletor da Visao Geral passou a ocultar o sufixo tecnico `- WhatsApp`, usando o mesmo utilitario compartilhado aplicado na tela de Conversas e na Analise Gestora.
- O card "Receita (Matriculas)" foi removido da grade principal, porque a operacao UNOPAR fecha valor/matricula no sistema academico e nao registra receita no CRM.
- O card "Mensalidade Media" foi substituido por "Leads Quentes", usando `contact.temperature = hot` para destacar leads com prioridade de retomada.
- Em 16/05/2026, o modal "Alertas de Pipeline" foi limpo para o uso real da UNOPAR: a secao "Prontos para Fechar" foi removida, valores/probabilidade deixaram de aparecer nos cards e o subtitulo dos leads passou a mostrar tempo parado (`Parado ha X dias`).
- A secao "Sem Proximo Passo" passou a funcionar como indicador numerico, sem listar dezenas de nomes sem filtro de polo, e orienta a equipe a agendar retomadas de WhatsApp.

Tambem foi corrigido o grafico "Funil de Captacao de Alunos", aumentando o espaco do eixo esquerdo para nao cortar nomes longos como "Dados/Documentos Solicitados" e "Pagamento/Contrato Pendente".

### Caixa de Entrada / Tarefas e historico

Textos ajustados:

- Risco (resgate e inscricoes paradas) -> Risco: Leads e Inscricoes Paradas
- Oportunidades (novos cursos) -> Oportunidades de Matricula
- Estado vazio: Sem oportunidades de matricula destacadas agora.

A tela foi refinada para funcionar como mesa operacional de pendencias e historico:

- A tela passou a se chamar "Tarefas e historico".
- Subtitulo: Pendencias manuais e movimentacoes da I.A./CRM por polo.

### Acabamento pre-entrega

- Em 17/05/2026, foram removidos residuos de debug local do shell protegido, controller do Kanban e registro de service worker, incluindo chamadas para o endpoint local `127.0.0.1:7242`.
- O menu mobile/tablet foi ajustado para evitar duplicidade de Auditoria: `Auditoria` continua como item principal e `Analise Gestora` entrou no menu "Mais".
- O guia interno `/guia` e o arquivo externo `docs/guia-gabriel.html` passaram a chamar `/inbox` de `Caixa de Entrada`, alinhando o texto com o menu real do CRM.
- Em 17/05/2026, as permissoes do papel `gestor` foram refinadas para o uso do Gabriel: ele continua com acesso operacional a contatos, Kanban, WhatsApp, Caixa de Entrada e Configuracoes > Geral, mas acoes sensiveis ficaram restritas a `admin`, incluindo editar ou criar estrutura de board, excluir contato, alternar status por clique direto, pausar/ativar auditoria da I.A. por conversa e acessar a aba `Dados`.
- Foi adicionado filtro por instancia/WhatsApp: Todos os polos ou um polo especifico.
- Ao selecionar um polo, os contadores, pendencias, historico automatico, leads parados, oportunidades e sugestoes respeitam aquele WhatsApp.
- A tela mostra o escopo atual para evitar confusao quando houver varios polos conectados.
- A visao "Todos os polos" continua disponivel para consolidar a operacao inteira.
- As sugestoes passaram a usar acoes mais claras:
  - Criar retomada para leads parados.
  - Retomar para leads sem retorno.
  - Acompanhar matricula para oportunidades de matricula.
- Ao aplicar uma sugestao, o CRM cria uma tarefa de acompanhamento em vez de apenas registrar uma acao generica.
- Essa tela nao substitui Kanban, Analise Gestora ou Auditoria; ela funciona como mesa de pendencias e historico operacional.
- Em 16/05/2026, o texto dos cards de leads parados foi corrigido para exibir tempo legivel (`há 2 dias`, `há 3 horas`) ou `—` quando a data estiver ausente/invalida, removendo a abreviacao ambigua que aparecia como "Lead parado há TV".
- Em 16/05/2026, os cards da visao geral (`Atrasados`, `Hoje`, `Sugestoes criticas` e `Pendencias`) deixaram de ser apenas atalhos visuais e passaram a filtrar ativamente a lista de conversas do WhatsApp.
- Cada card tem estado ativo, clique repetido remove o filtro, e a lista exibe somente conversas do criterio selecionado: mais de 24h com contato criado, movimentadas hoje, risco alto/score abaixo de 30, ou sem mensagem recebida do aluno nas ultimas 48h.
- Os filtros respeitam o polo selecionado e abrem a conversa filtrada diretamente em `/whatsapp?conversationId=...&instanceId=...`.

### Candidatos (Alunos)

A tela de candidatos foi refinada para deixar de parecer uma lista generica de contatos e passar a apoiar a leitura comercial do atendimento:

- O estagio exibido passa a priorizar a etapa real do funil detectada pela IA/WhatsApp, como Atendimento Iniciado, Valores/Condicoes Enviados, Dados/Documentos Solicitados ou Inscricao em Andamento.
- A coluna Curso / Processo passa a usar dados enriquecidos da inteligencia operacional, negocios e campos personalizados para mostrar curso, modalidade, score e temperatura quando existirem.
- Foi adicionado filtro por polo/instancia de WhatsApp, preparando a expansao para os 14 polos.
- Foi adicionado filtro por temperatura do lead: On fire, Quente, Morno, Frio e Sem score.
- Em 16/05/2026 foi removida a badge antiga de reservas FullHouse da lista de candidatos. A coluna agora exibe a temperatura real do lead (`Frio`, `Morno`, `Quente`, `Em chamas` ou `—`) usando `contact.temperature`.
- Contatos internos configurados na auditoria, como Gabriel, secretaria, vendedor ou comercial do polo, sao ocultados da lista de candidatos quando identificados.
- Quando existe conversa vinculada, a linha do candidato ganha atalho para abrir diretamente a conversa no WhatsApp do CRM.

Objetivo:

- A tela deve ajudar Priscila/Gabriel a localizar alunos reais, entender em que etapa estao e abrir rapidamente a conversa que gerou aquele status.

### Assistente interno

O painel lateral de IA foi alinhado ao contexto do projeto:

- Nome generico "CRM Pilot" / "Assistente IA" passa a aparecer como Assistente de Matriculas.
- Subtitulo padrao: Analise de leads e matriculas.
- Atalhos ajustados para linguagem de leads, funil e matriculas.

Esse assistente e para apoio gerencial dentro do CRM, nao para atendimento automatico dos alunos no WhatsApp.

### Branding / aba do navegador

- Titulo/metadata atualizado para CRM Unopar.
- Favicon e icones do app atualizados com a logo oficial UNOPAR enviada pela cliente.
- Observacao: favicons podem ficar em cache no navegador. Em caso de atraso visual, usar reload forte ou janela anonima.

## Ajustes de IA

### GPT-5 Mini

Foi adicionada a opcao de modelo OpenAI:

- Nome exibido: GPT-5 Mini
- ID tecnico: `gpt-5-mini`
- Preco exibido: `$0.25 / $2`

Status atual da configuracao de IA:

- Provedor: OpenAI
- Modelo selecionado: `gpt-5-mini`
- Tela mostra: "Pronto para uso".

### Correcao de geracao de board por IA

Erro corrigido:

```text
Invalid schema for response_format 'response': ... Missing 'estimatedDuration'
```

Causa:

- O campo `estimatedDuration` estava opcional no schema de saida do board.
- O structured output da OpenAI exigia todos os campos declarados em `required`.

Correcao:

- `estimatedDuration` passou a ser obrigatorio em `lib/ai/tasks/schemas.ts`.

## Auditoria de Polos

Tela: `/audits`

Objetivo:

- Analisar conversas dos leads por polo.
- Identificar gargalos do atendimento humano.
- Gerar diagnostico por polo com nota, gargalos, pontos positivos e plano de acao.

Ajustes feitos:

- Texto "14 polos ativos" deixou de ser fixo.
- Agora a tela exibe a quantidade real de polos/WhatsApps conectados.
- Quando nao ha instancias conectadas, a tela mostra estado vazio explicando que nenhum polo foi conectado ainda.
- A auditoria passa a usar a IA configurada na Central de I.A. da organizacao, em vez de um modelo Gemini fixo.
- A rota valida se ha mensagens antes de auditar.
- A auditoria so pode ser rodada por usuarios `admin` ou `gestor`.
- Prompt ajustado para considerar modalidade EAD/Semipresencial.
- Em 16/05/2026 foi criada a seção "Saúde dos polos" no topo de `/audits`, antes da lista de auditorias. Ela usa o endpoint `GET /api/whatsapp/instances/health` para mostrar, por polo, status conectado/desconectado, conversas, mensagens, contatos criados, ultima mensagem e ultima auditoria.
- O endpoint cruza `whatsapp_instances`, `whatsapp_conversations`, `whatsapp_messages` e `whatsapp_pole_audits`, respeitando a organização do usuário autenticado e liberando acesso apenas para `admin` ou `gestor`.
- Em 16/05/2026, as linhas da tabela "Saúde dos polos" passaram a ser clicáveis e selecionam o mesmo polo do painel lateral de auditoria, inclusive via teclado (`Enter` ou espaço).
- A tabela também ganhou coluna `Alertas`, com badges para `Desconectado`, `Sem atividade recente`, `Sem auditoria` e `Baixa captação`, facilitando priorização visual antes de abrir o detalhe do polo.
- Em 17/05/2026, a tela `/audits` passou a ocultar o sufixo tecnico `- WhatsApp` nos nomes dos polos, incluindo tabela de saude, lateral, cabecalho do relatorio individual e historico.
- A escala visual da auditoria foi refinada para `Saudável` em nota >= 85, `Regular` em nota >= 70, `Atenção` em nota >= 40 e `Auditoria crítica` abaixo de 40; o contador de saudaveis agora explicita o criterio `nota ≥ 85`.
- A coluna `Alertas` tambem mostra badge da ultima auditoria quando a nota esta abaixo de 85, para alinhar a tabela com os indicadores do topo.
- O card individual deixou de mostrar `Potencial de matrícula` e passou a mostrar `Risco de perda`, com leitura mais direta para Gabriel e gestao.
- Dívida técnica registrada: `lib/evolution/instanceHealth.ts` ainda usa `whatsapp_conversations!inner` para parte da contagem de mensagens; esse padrão já causou falha silenciosa no relatório gestor e deve ser revisado em saneamento futuro, sem bloquear os alertas visuais deste ciclo.
- Refinamento visual/operacional em 13/05/2026:
  - o relatorio deixou de exibir diagnostico e plano como blocos longos;
  - o card passou a mostrar mensagens analisadas, tendencia contra a auditoria anterior e prioridade para a gestao;
  - oportunidades de conversao passaram a aparecer em uma area propria;
  - o plano de acao passou a ser renderizado como checklist numerado;
  - o historico recente passou a mostrar nota, status, delta e quantidade de mensagens analisadas;
  - o prompt passou a exigir gargalos com evidencia, oportunidades comerciais praticas e plano numerado para Gabriel/gestao aplicar.
- Refinamento de historico em 14/05/2026:
  - os cards de "Historico recente" passaram a ser clicaveis;
  - ao clicar em uma auditoria antiga, o CRM abre o relatorio completo daquele periodo em modal;
  - a visualizacao historica usa o mesmo layout do relatorio atual, incluindo nota, diagnostico, gargalos, pontos positivos, oportunidades e plano de acao;
  - a comparacao de tendencia considera a auditoria imediatamente anterior ao historico selecionado, quando existir.
- Auditoria semanal automatica:
  - nova rota interna: `/api/admin/audit/weekly`;
  - cron da Vercel configurado em `vercel.json` para chamar a rotina diariamente as 11:00 UTC;
  - a rota cria no maximo uma auditoria por polo conectado dentro da semana corrente, evitando duplicar relatorios;
  - o botao manual "Refazer Auditoria agora" continua existindo para gerar diagnostico sob demanda;
  - quando `CRON_SECRET` estiver configurado, a rota exige o header `Authorization: Bearer [CRON_SECRET]`;
  - a rotina usa as instancias de WhatsApp com status `connected` e grava os relatorios na tabela existente `whatsapp_pole_audits`, sem nova migration.

Uso recomendado:

- Rodar auditoria automaticamente 1 vez por semana por polo, para formar historico comparavel.
- Usar a auditoria manual apenas quando houver mudanca importante no atendimento ou quando Priscila/Gabriel quiserem reavaliar um polo antes da proxima semana.
- Comparar os historicos para ver se a nota, tempo de resposta, gargalos e plano de acao melhoraram ou pioraram ao longo das semanas.

### Sincronizacao dos telefones das instancias

Contexto:

- Em 16/05/2026 foi identificado que os registros de `whatsapp_instances` estavam com `phone = null`.
- Quando uma instancia ja esta conectada na Evolution API, o CRM precisa salvar o numero do WhatsApp para facilitar operacao por polo, leitura de saude e diagnosticos futuros.

Implementacao definida:

- Nova rotina isolada em `lib/evolution/instancePhoneSync.ts`.
- Novo endpoint administrativo: `POST /api/whatsapp/instances/sync-phones`.
- A rota exige usuario autenticado com role `admin`.
- A rotina le `evolution_api_url` em `organization_settings`.
- Para cada instancia ativa do tenant, usa o proprio `instance_token` salvo na instancia e chama `GET /instance/fetchInstances` na Evolution API.
- A rotina extrai o numero a partir de `ownerJid` ou campos equivalentes (`owner`, `number`, `phone`, `jid`, `wuid`, inclusive dentro de `instance`, `data` ou `me`) e salva o valor normalizado em `whatsapp_instances.phone`.
- A rotina nao cria, reconecta, desconecta, recria QR Code nem altera webhooks. Ela e apenas um backfill de numeros para instancias ja conectadas.
- Teste unitario criado em `lib/evolution/instancePhoneSync.test.ts` para validar extracao de telefone e uso do token individual de cada instancia.

Status:

- Implementacao criada em 16/05/2026.
- Deploy de producao gerado pelo commit `6ab1d71`.
- Endpoint executado em producao em 16/05/2026 com usuario admin.
- Resultado: 8 instancias ativas escaneadas, 8 telefones atualizados, 0 ignoradas e 0 falhas.
- Antes da execucao: 9 instancias totais, 8 ativas, 0 com `phone` preenchido.
- Depois da execucao: 9 instancias totais, 8 ativas, 8 com `phone` preenchido.
- A unica instancia ainda sem `phone` e Sao Pedro - WhatsApp, porque estava com status `disconnected` e ficou fora do backfill por seguranca.

### Transcricao de audios do WhatsApp

Objetivo:

- Permitir que a I.A. entenda audios enviados por alunos e vendedores.
- Usar a transcricao na auditoria, memorias, resumo, lead score e movimentacao de cards no Kanban.

Como ficou definido:

- A transcricao usa somente OpenAI/Whisper.
- Nao ha fallback com Gemini neste fluxo, porque o CRM UNOPAR esta configurado com OpenAI.
- Audio do aluno e salvo como `[Áudio transcrito - Aluno]`.
- Audio do vendedor e salvo como `[Áudio transcrito - Vendedor]`.
- Se a transcricao falhar, a mensagem fica marcada como `[Áudio não transcrito]` para a interface e a auditoria nao esconderem o problema.
- Existe uma rotina administrativa para processar audios recentes em lotes, sem duplicar audios ja transcritos. A API aceita janela de 1 a 30 dias e limite maximo de 5 audios por execucao.
- A tela WhatsApp > Agente I.A. possui o botao "Transcrever pendentes" para rodar esse backfill por instancia em lotes de ate 5 audios, usando a data real da mensagem no WhatsApp para ignorar historico antigo importado.
- Audios antigos podem falhar quando a Evolution nao consegue mais baixar a midia do WhatsApp (`media_stream_unavailable`). Nesses casos, a falha fica visivel e o audio nao e reprocessado em loop.
- Em 16/05/2026 foi descartada a alteracao para aceitar `messageIds` no endpoint de backfill. O historico de dezembro/2025 e janeiro/2026 nao sera reprocessado, porque esta fora do objetivo atual do CRM: monitorar leads e trafego pago ativo.

Estado atual:

- Saquarema - WhatsApp esta conectado em producao e recebendo conversas reais.
- A auditoria ja gerou diagnosticos reais para Saquarema.
- Base validada em 11/05/2026: 1 instancia conectada, 53 contatos, 53 negocios, 2072 conversas, 1240 mensagens, 216 sugestoes de etapa e 51 registros de inteligencia operacional.
- Audios validados em 11/05/2026: 184 mensagens de audio, 50 transcritas e 134 pendentes de transcricao/backfill.
- Existem 2 auditorias registradas para Saquarema, com 100 mensagens analisadas por auditoria.

Estado operacional validado em 16/05/2026:

- 9 instancias de WhatsApp cadastradas.
- 8 instancias conectadas.
- 1 instancia desconectada: Sao Pedro - WhatsApp.
- 2.097 conversas cadastradas.
- 1.540 mensagens cadastradas.
- 73 contatos/candidatos.
- 73 negocios/deals.
- 0 follow-ups pendentes.
- 62 sugestoes de etapa pendentes.
- 2 contatos internos ativos cadastrados na auditoria.
- Audios: 228 no total, 73 transcritos, 115 marcados como falha e 40 ainda sem transcricao.
- Observacao importante: o numero bruto de 2.097 conversas inclui 1.975 conversas sem mensagem. A base util para diagnostico imediato era de 122 conversas com mensagem.

Validacao adicional em 16/05/2026:

- O endpoint de producao `POST /api/admin/whatsapp/audio-transcriptions/backfill` foi executado sem alteracao de codigo, com payload `{ "days": 30, "limit": 5 }`.
- Resultado do backfill: `200 OK`, `scanned: 0`, `pending: 0`, `remainingPending: 0`, `processed: 0`, `transcribed: 0`, `failed: 0`, `skipped: 0`.
- Na janela dos ultimos 30 dias nao ha audio vazio para transcrever. O que existe nessa janela sao 73 audios ja transcritos e 5 audios ja marcados como falha.
- Os 40 audios ainda vazios ficaram fora da janela operacional: 24 em Saquarema Novo - WhatsApp, principalmente de dezembro/2025 e janeiro/2026, e 16 em Saquarema - WhatsApp anteriores a 16/04/2026.
- Decisao operacional: nao criar backfill por `messageIds` agora e nao reprocessar audio antigo/importado. O backfill de 30 dias cobre o caso de uso atual.

Diagnostico das conversas sem contato:

- A base possui 2.097 conversas e 1.540 mensagens.
- Em 30/04/2026 foram criadas 2.038 conversas pelo despejo inicial de historico da Evolution; 2.015 delas ficaram sem `contact_id`.
- A partir de 02/05/2026 existem 59 conversas criadas com mensagem: 49 com `contact_id` e 10 sem `contact_id`.
- As 10 conversas recentes sem `contact_id` nao indicam, por enquanto, falha generalizada de criacao de lead: 3 sao entradas `phone = 0` / WhatsApp Business com video/status e 7 sao historicos do Saquarema Novo importados em 14/05/2026, com mensagens reais de dezembro/2025 e janeiro/2026.
- Conclusao operacional: a diferenca grande entre conversas e contatos vem principalmente de historico importado, nao de bug atual massivo. Ainda assim, a criacao de contatos deve ser monitorada quando novos polos receberem conversas reais de alunos.

Correcao operacional aplicada em 16/05/2026:

- As configuracoes de I.A. das instancias Cabo Frio - WhatsApp, Tres Rios - WhatsApp e Sao Pedro - WhatsApp estavam com `reply_mode = copilot`, `follow_up_enabled = false`, mas `monitor_only = false`.
- Foi aplicado `monitor_only = true` nas tres configuracoes em `whatsapp_ai_config`.
- Apos a correcao, as tres ficaram com:
  - `reply_mode = copilot`;
  - `monitor_only = true`;
  - `follow_up_enabled = false`;
  - `auto_create_contact = true`;
  - `auto_create_deal = true`;
  - `stage_move_mode = auto_move`.
- Essa correcao reforca o modo auditoria/copiloto e evita configuracao ambigua entre a tela e o comportamento esperado da I.A.

Correcao de confianca do funil aplicada em 16/05/2026:

- Todas as 9 configuracoes em `whatsapp_ai_config` foram ajustadas de `stage_move_min_confidence = 0.85` para `0.60`.
- Motivo: a confianca media real das sugestoes estava em torno de `0.565`, entao `0.85` deixava os leads presos em `Lead Novo` e transformava o Kanban em uma fila manual.
- A tela de configuracao da I.A. do WhatsApp passou a expor o campo "Confiança mínima para mover stage", visivel apenas quando `stage_move_mode = auto_move`.
- O range editavel ficou entre `0.40` e `0.95`, com passo de `0.05`, e o helper explica que valores altos travam o funil e valores baixos movem rapido demais.

Diagnostico conversa x contato validado em 16/05/2026:

- Conversas totais: 2.097.
- Conversas com pelo menos uma mensagem: 122.
- Conversas sem nenhuma mensagem: 1.975.
- Conversas com `contact_id`: 72.
- Conversas sem `contact_id`: 2.025.
- Conversas com mensagem e sem `contact_id`: 50.
- `auto_create_contact` e `auto_create_deal` estavam ativos em todas as instancias verificadas.
- Em 16/05/2026 foi criado o endpoint `POST /api/whatsapp/conversations/backfill-contacts` para corrigir conversas historicas/importadas que nao passaram pelo hook de mensagem nova. O endpoint e restrito a `admin` e `gestor`, aceita `instanceId`, `days` e `limit`, busca conversas sem `contact_id`, ignora grupos, exige `phone` e confirma pelo menos uma mensagem recebida (`from_me = false`) antes de criar ou vincular contato.

Leitura do diagnostico:

- A proporcao 2.097 conversas / 73 contatos nao significa que 2.024 leads uteis deixaram de virar contato.
- A maior parte do volume vem de conversas sincronizadas/importadas sem mensagem util.
- O ponto de atencao atual e menor: depois de 02/05/2026 ha 10 conversas com mensagem e sem `contact_id`, sendo a maioria historico antigo importado em lote ou entradas `phone = 0` / WhatsApp Business.
- A criacao de contatos deve continuar sendo monitorada nos polos novos quando chegarem conversas reais de alunos.
- A hipotese mais provavel e que parte dessas conversas veio de sincronizacao/importacao historica e nao passou pelo fluxo normal de webhook/I.A. que cria contato e negocio.
- Para reprocessar historico util com seguranca, usar o backfill de contatos em lotes pequenos. O padrao recomendado e comecar por `limit: 50` e `days: 30`, aumentando a janela apenas quando o objetivo for recuperar conversas antigas de polos especificos.

Proximas verificacoes recomendadas:

1. Rodar o backfill de contatos por polo, acompanhando `created`, `linked`, `skipped` e `failed`.
2. Separar conversas historicas/importadas de conversas novas recebidas apos a configuracao da I.A.
3. Classificar os 112 audios com falha entre midia expirada/indisponivel, erro Evolution, erro OpenAI ou falta de identificador de midia.
4. Cadastrar contatos internos dos polos, incluindo vendedores, secretaria, comercial e numeros administrativos.
5. Evoluir a visao de saude por polo para incluir audios pendentes/falhados e status da I.A.

Checklist para ativar novos polos:

1. Criar uma instancia de WhatsApp para cada polo.
2. Gerar o link publico `/scan/[instance_id]` e enviar para o responsavel do polo escanear o QR Code.
3. Confirmar que a instancia mudou para `connected`.
4. Confirmar que a I.A. da instancia esta em modo auditoria/copiloto, com movimentacao de Kanban configurada.
5. Sincronizar chats iniciais da instancia.
6. Confirmar que mensagens novas entram em `whatsapp_messages`.
7. Confirmar que a instancia aparece nos filtros e telas principais: WhatsApp, Candidatos, Analise Gestora, Tarefas e historico e Auditoria de Polos.
8. Rodar backfill/transcricao dos audios recentes quando houver audios pendentes.
9. Rodar a primeira auditoria por polo apos haver historico suficiente de conversas reais.
10. Conferir se candidatos, atividades, leads parados e sugestoes ficam atribuidos ao polo correto.

## Analise Gestora

Tela: `/reports`

Foi adicionada uma visao gestora inspirada na implantacao da Clara/Talk The Talk, mas adaptada para o contexto de captacao universitaria da UNOPAR.

Objetivo:

- Consolidar conversas de WhatsApp por periodo.
- Comparar volume e qualidade dos atendimentos por polo.
- Identificar cursos, modalidades, objecoes e etapas mais frequentes.
- Ajudar Priscila/Gabriel a enxergar gargalos sem depender de acessar conversa por conversa.

Fonte dos dados:

- `whatsapp_conversations`: conversas, data da ultima mensagem e polo/instancia.
- `whatsapp_lead_scores`: score, temperatura e estagio de compra.
- `whatsapp_chat_memory`: memorias extraidas pela IA.
- `whatsapp_conversation_summaries`: resumo, pontos-chave e proximas acoes.
- `whatsapp_conversation_labels`: etiquetas aplicadas pela IA/equipe.
- `whatsapp_operational_intelligence`: perfil do aluno, sinais do vendedor e decisao de pipeline exibidos no painel lateral do WhatsApp.
- `deals` e `board_stages`: card e etapa do funil quando houver contato vinculado.

Indicadores exibidos:

- Conversas no periodo.
- Score medio.
- Matriculas detectadas.
- Leads em risco.
- Ranking de polos.
- Ranking de cursos de interesse.
- Ranking de modalidades.
- Objecoes recorrentes.
- Sinais de atendimento: qualificacao, modalidade, curso, valores/condicoes, documentos e inscricao/matricula.
- Etapas detectadas.
- Ultimos aprendizados.

Filtros de periodo implementados:

- Hoje
- Ontem
- 7 dias
- 14 dias
- 30 dias
- Este mes
- Mes anterior
- Personalizado

Regra do periodo:

- o periodo usa a data da ultima mensagem da conversa no WhatsApp (`last_message_at`);
- isso evita misturar conversas antigas reprocessadas pela IA com conversas realmente novas do dia;
- no modo personalizado, a data final inclui o dia inteiro escolhido.

Rota criada:

```text
/api/reports/enrollment-intelligence
```

Observacao:

- a UNOPAR agora segue o mesmo nivel de maturidade da Clara, mas com linguagem universitaria;
- a migration `20260430203000_unopar_clara_maturity.sql` ja foi aplicada no Supabase da UNOPAR;
- alem das tabelas de inteligencia ja existentes, a operacao usa `whatsapp_operational_intelligence` e `whatsapp_stage_suggestions`;
- conversas internas podem ser excluidas por configuracao na tabela `whatsapp_internal_contacts`;
- a tela Configuracoes > Geral possui o gerenciador "Contatos Internos da Auditoria" para cadastrar equipe, secretaria, vendedores e gestores que nao devem entrar na Analise Gestora.
- em 12/05/2026, o relatorio foi refinado para agregar todas as conversas do periodo, normalizar cursos/objecoes/etiquetas e evitar que valores genericos ou frases longas poluam os rankings.
- as etiquetas recorrentes foram filtradas para excluir termos tecnicos/contextuais como WhatsApp, CRM, UNOPAR, auditoria e nomes de polo, preservando apenas sinais uteis para diagnostico comercial.
- em 16/05/2026, as etiquetas automaticas `new lead` e `new_lead` tambem passaram a ser removidas das etiquetas recorrentes da Analise Gestora, porque representam criacao tecnica de lead e nao um sinal comercial.
- em 17/05/2026, os nomes dos polos retornados por `/api/reports/enrollment-intelligence` passaram a remover o sufixo tecnico `- WhatsApp`, deixando rankings e ultimos aprendizados com nomes limpos como `Saquarema`, `Cabo Frio` e `Tres Rios`.
- em 16/05/2026, foi corrigido o bug que fazia o Score medio aparecer como `0%` em periodos com muitas conversas. A rota `/api/reports/enrollment-intelligence` deixou de buscar scores, memorias, resumos, etiquetas e inteligencia operacional com uma lista gigante de `conversation_id` na URL do PostgREST. A primeira tentativa usando `whatsapp_conversations!inner` falhou em producao e era capturada por `optionalRows`; a solucao final busca as tabelas de inteligencia por `organization_id` e filtra em JavaScript pelo conjunto de conversas ja apurado para o periodo/polo.

## WhatsApp / I.A. no padrao Clara

Objetivo:

- manter a I.A. ligada como auditor/copiloto interno;
- analisar conversas de alunos sem enviar respostas automaticas;
- gerar memoria, score, etiquetas, resumo, inteligencia operacional e decisao de pipeline;
- mover cards automaticamente apenas quando houver confianca suficiente;
- permitir que a equipe mova manualmente ou confirme/ignore sugestoes.

Estruturas adicionadas:

- `whatsapp_ai_config.reply_mode`: `copilot`, `auto_reply` ou `disabled`;
- `whatsapp_ai_config.stage_move_mode`: `auto_move` ou `suggest_only`;
- `whatsapp_ai_config.stage_move_min_confidence`: confianca minima para mover automaticamente;
- `whatsapp_stage_suggestions`: sugestoes persistidas de etapa;
- `whatsapp_operational_intelligence`: perfil do aluno, sinais da venda, decisao de pipeline e padroes aprendidos;
- `whatsapp_internal_contacts`: contatos internos/polos/equipe que nao devem entrar na Analise Gestora.

Campos personalizados recomendados:

- Polo de interesse (`poloDeInteresse`);
- Curso (`curso`);
- Modalidade (`modalidade`);
- Turno (`turno`);
- Bolsa/Desconto (`bolsaDesconto`);
- Documentos pendentes (`documentosPendentes`);
- Motivo de perda (`motivoDePerda`).

Regra operacional:

- a I.A. nao responde alunos enquanto `reply_mode = copilot`;
- follow-up automatico fica desligado fora de `auto_reply`;
- cards podem ser movidos pela I.A. quando atingem a confianca minima configurada;
- excecao operacional: `Atendimento Iniciado` pode ser movido automaticamente a partir de 45% de confianca, por ser uma etapa inicial e de baixo risco;
- quando a confianca nao for suficiente, a sugestao fica pendente para a equipe clicar em `Mover card` ou `Ignorar`;
- correcoes humanas continuam permitidas e registradas como origem humana.

Estado validado em 11/05/2026:

- `reply_mode = copilot`;
- `stage_move_mode = auto_move`;
- `stage_move_min_confidence = 0.60`;
- `Atendimento Iniciado` usa regra especial de 0.45 para evitar cards presos no inicio quando a I.A. detecta atendimento humano;
- `monitor_only = true`;
- memorias, etiquetas, lead scoring, resumo, criacao de contato e criacao de negocio estao ativos;
- follow-ups automaticos estao desligados;
- 49 sugestoes de etapa estao pendentes para revisao e 167 foram superseded por sugestoes mais recentes.

## Ciclo de refinamento apos a varredura do CRM

Depois da analise geral do CRM, o projeto passou por um ciclo de maturacao para sair de uma configuracao funcional e virar uma operacao mais redonda para uso real com cliente.

### Organizacao e fonte de verdade

- `docs/unopar-piloto-implantacao.md` ficou como documento oficial da UNOPAR.
- `DOCUMENTACAO.md` ficou apenas como ponteiro curto para a documentacao oficial da UNOPAR.
- O e-mail do Supabase da UNOPAR foi registrado: `pryscyllamoraes@icloud.com`.
- A proposta comercial de R$ 2.500/mes por 60 dias foi registrada.
- O posicionamento foi reforcado: diagnostico e auditoria agora; atendimento automatico por IA fica para fase futura.

### Maturidade de IA e painel no WhatsApp

- A experiencia do WhatsApp foi elevada ao padrao Clara, mas adaptada para o contexto universitario.
- A lateral de inteligencia passou a mostrar sugestao de etapa, inteligencia operacional, score, etiquetas, memoria, follow-ups e resumo.
- Foram adicionadas sugestoes persistidas de etapa e inteligencia operacional por conversa.
- Em 17/05/2026, a tela de Conversas passou por ajuste de legibilidade para Gabriel: o seletor de instancia remove o sufixo tecnico `- WhatsApp`, o painel mostra `Perfil do lead` em vez de `Aluno`, o Lead Score traduz os estagios para portugues e as chaves de memoria aparecem em linguagem humana.
- Em 17/05/2026, a deteccao local de intents foi calibrada para sinais tipicos da UNOPAR: pedido de informacoes, citacao de curso/area e duvida sobre modalidade agora geram intents proprios (`info_request`, `course_inquiry`, `modality_inquiry`) e somam score comercial mesmo quando o lead nao usa linguagem generica de compra.
- O prompt da inteligencia tambem passou a orientar chaves de memoria mais naturais em portugues, como `curso_de_interesse`, `formato_de_aula` e `interesse_em_cursos_de_saude`, evitando compostos roboticos como `interesse_cursos_saude_saquarema`.
- A IA ficou em modo `copilot`/auditoria, sem responder alunos automaticamente.
- A movimentacao automatica foi calibrada por confianca.
- A tela WhatsApp > Agente I.A. foi refinada para separar auditoria de atendimento automatico:
  - aviso claro de que a I.A. nao envia mensagens no modo auditoria;
  - campos de saudacao, horario, delay e transferencia ficam fora do fluxo principal quando nao ha resposta automatica;
  - o campo `Papel` passou a aceitar texto maior sem cortar a descricao do agente;
  - o aviso duplicado de auditoria foi removido para reduzir ruido visual;
  - `Pausa inteligente` foi renomeada para `Detectar pedido de humano / insatisfação`, deixando claro que e um sinal de auditoria, nao uma resposta enviada ao aluno;
  - a configuracao ficou mais segura para Gabriel/Priscila entenderem o que esta ativo.

### Analise Gestora e relatorios

- A tela `/reports` passou a consolidar a operacao por periodo, polo, curso, modalidade, objecoes e etapa.
- A rota `/api/reports/enrollment-intelligence` foi criada para alimentar essa visao.
- O periodo passou a considerar a ultima mensagem real da conversa (`last_message_at`).
- A rota foi fortalecida para nao quebrar quando houver dados incompletos.
- Contatos internos podem ser excluidos da analise para nao poluir os indicadores.
- O calculo dos indicadores passou a usar todas as conversas do periodo, enquanto a tabela "Ultimos aprendizados" continua exibindo apenas a amostra recente para leitura.
- Cursos, modalidades, objecoes e etiquetas passaram por normalizacao para consolidar termos como `valor/bolsa`, `documentos`, `polo/localizacao`, `tempo/disponibilidade` e comparacao com concorrente.
- Etiquetas recorrentes passaram a funcionar como leitura de gargalo e atendimento, nao como lista tecnica de origem/contexto.
- O botao "Atualizar analise" exibe feedback de carregamento e horario da ultima atualizacao para evitar a impressao de que o clique nao executou nada quando os dados permanecem iguais.
- A interface tambem filtra etiquetas tecnicas no cliente para impedir que termos como WhatsApp, UNOPAR, CRM, auditoria ou nomes de polo voltem a aparecer por dados antigos.
- Saudacoes, novos contatos, `greeting`, variacoes com underline/hifen e marcadores de local/polo tambem sao ocultados das etiquetas recorrentes para preservar a leitura comercial.
- Etiquetas de modalidade ou curso soltas deixam de aparecer como etiquetas recorrentes, pois ja existem nos blocos de Modalidades e Cursos. Sinais como envio de documentos, transferencia/troca, aproveitamento de disciplinas, suporte academico e agendamento sao consolidados para leitura gerencial.
- A tela tambem agrupa etiquetas antigas no cliente, unificando variacoes de agendamento, suporte tecnico/problema tecnico, consulta de vagas e prioridade alta.
- `Alta prioridade` e `prioridade alta` sao tratadas como o mesmo sinal, e marcadores genericos como `engajamento` nao entram nas etiquetas recorrentes da gestao.

### Dashboard, textos e experiencia do gestor

- Dashboard e Caixa de Entrada foram adaptados para linguagem de leads, matriculas e gargalos.
- Termos genericos de vendas foram trocados por termos do contexto UNOPAR.
- O grafico do funil foi ajustado para nao cortar nomes longos das etapas.
- A auditoria de polos deixou de exibir "14 polos ativos" de forma fixa e passou a refletir conexoes reais.

### WhatsApp, midias e audios

- QR Code publico foi validado com o polo Saquarema.
- O erro de token pendente da Evolution foi corrigido.
- Imagens e midias passaram a usar proxy interno para nao quebrar na conversa.
- Audios passaram a ser transcritos com OpenAI/Whisper.
- A transcricao passou a diferenciar audio de aluno e audio de vendedor.
- O backfill de audios foi reduzido para lotes seguros e passou a ignorar midias antigas/importadas indisponiveis.
- PDFs recebidos no WhatsApp passaram a ter pre-visualizacao dentro da conversa, botao para abrir o documento e leitura pela OpenAI.
- A leitura do PDF fica salva como `[PDF analisado - Aluno]` ou `[PDF analisado - Vendedor]`, para a IA usar comprovantes, diplomas, documentos, boletos, contratos e anexos importantes na memoria, score, auditoria e movimentacao do funil.

### Padrao de entrada do trafego pago

- Algumas campanhas de WhatsApp usam mensagem inicial pre-preenchida, por exemplo:
  - "Ola! Quero informacoes sobre os cursos de saude em Saquarema. 😊"
  - "Ola! Tenho interesse e queria mais informacoes, por favor."
- Quando esse texto aparece no inicio da conversa, a IA deve tratar como sinal provavel de origem em trafego pago/campanha, nao como conversa organica comum.
- A frase "cursos de saude em Saquarema" indica area de interesse `Saude` e polo `Saquarema`, mas nao deve ser gravada como nome de curso especifico.
- Como o lead pode apagar ou alterar a mensagem antes de enviar, a ausencia desse texto nao prova que a conversa nao veio do trafego.
- Esse padrao ajuda a separar, na analise comercial, o que veio de campanha e o que apareceu como conversa avulsa ou suporte de aluno.

### Cards, sugestoes e compatibilidade entre clientes

- Os botoes `Mover card` e `Ignorar` foram revisados.
- O erro `Profile not found` foi corrigido.
- As acoes ficaram menos dependentes de colunas especificas de um unico cliente, o que melhora a reutilizacao em outros CRMs.
- `Atendimento Iniciado` passou a ter regra especial de 45% de confianca para evitar card preso no inicio.
- Etapas sensiveis continuam exigindo confianca alta.

### Lead Score

- O score passou a ser limitado pela etapa real do lead.
- `100/100` ficou reservado para fechamento/matricula real.
- A base da UNOPAR foi recalibrada: 51 registros verificados e 9 ajustados.
- Nenhum lead nao-fechado permaneceu como `100/100` apos a correcao.
- Em 17/05/2026, a temperatura `Morno` passou a iniciar em `25/100` em vez de `35/100`, porque no contexto UNOPAR um lead que pergunta curso, modalidade ou mensalidade ja demonstrou interesse comercial minimo e nao deve continuar como `Frio`.
- Essa nova calibracao vale para novas analises e proximos recalculos de score. Leads antigos ja gravados como `cold` nao mudam automaticamente sem backfill/sincronizacao posterior.
- Em 17/05/2026, foi criado o endpoint operacional temporario `POST /api/admin/backfill-lead-temperatures` para recalcular apenas a temperatura derivada dos scores recentes, sem recalcular o score inteiro. Ele e restrito a admin, aceita `days` ate 90 dias, `instance_id` opcional e `dryRun`.
- Este endpoint existe para corrigir historico apos mudanca de threshold de temperatura e nao deve ser usado como rotina diaria. A sequencia segura e rodar primeiro `{ "days": 30, "dryRun": true }`, conferir `wouldChange`, depois rodar `{ "days": 30 }` e validar `/whatsapp`, `/contacts` e `/reports`.

### Auditoria semanal e historico comparativo

- O historico recente da tela `/audits` passou a ser interativo.
- Ao clicar em uma auditoria antiga, o gestor consegue abrir a analise completa daquele periodo.
- A auditoria semanal automatica cria uma nova fotografia da operacao por polo, sem depender de alguem clicar manualmente.
- A rotina preserva o historico na tabela `whatsapp_pole_audits`, permitindo comparar evolucao por semana.
- A regra evita duplicidade: se o polo ja tiver auditoria na semana corrente, a rotina pula esse polo.
- Esse padrao sera importante quando os 14 polos estiverem conectados, porque Gabriel/Priscila poderao acompanhar melhora ou piora por unidade ao longo do tempo.

### Documento reutilizavel para proximos clientes

- Foi criado `docs/melhorias-crm-validadas.md`.
- Esse documento registra o que foi testado, corrigido e validado na UNOPAR para ser reaplicado em outros CRMs.
- Ele deve ser consultado antes de adaptar o CRM para uma nova cliente.

## Melhorias validadas em producao

Esta secao registra os ajustes finos feitos durante o uso real do polo Saquarema. Esses pontos devem servir como referencia para a expansao dos 14 polos e para proximos CRMs de outros clientes.

### QR Code e conexao WhatsApp

- O fluxo publico `/scan/[instance_id]` foi mantido sem login para o responsavel do polo conectar o WhatsApp.
- Foi corrigido o caso em que a instancia nascia com `instance_token = pending`, causando erro de QR Code na Evolution.
- A instancia Saquarema - WhatsApp foi reparada sem recriar a instancia, preservando o link publico e a configuracao existente.

### Midias, imagens e audios

- Imagens do WhatsApp passaram a carregar via proxy interno para evitar imagem quebrada na conversa.
- Audios passaram a exibir player e, quando transcritos, o texto aparece abaixo do audio.
- A transcricao diferencia fala do aluno e fala do vendedor:
  - `[Áudio transcrito - Aluno]`
  - `[Áudio transcrito - Vendedor]`
- Audios antigos/importados que nao estao mais disponiveis na Evolution sao marcados como falha de midia antiga/indisponivel, sem bloquear o uso normal do CRM.
- PDFs passam a abrir no proprio CRM, com pre-visualizacao e acao `Analisar PDF`.
- A analise de PDF usa OpenAI e salva o resumo tecnico/comercial no corpo da mensagem para a IA conseguir entender documentos anexados.
- A IA deve usar PDFs para reconhecer comprovante de pagamento, diploma, historico/certificado, CPF/RG, boleto, contrato, ficha de dados ou documento de matricula.

### Sugestoes e movimentacao de cards

- A lateral de inteligencia mostra `Proxima etapa sugerida` quando a IA identifica uma etapa provavel, mas ainda precisa de confirmacao.
- O botao `Mover card` permite aceitar a sugestao e mover o negocio no Kanban.
- O botao `Ignorar` permite descartar sugestoes incorretas.
- Foi corrigido o erro `Profile not found`, que acontecia em acoes de sugestao por diferenca de schema entre clientes.
- A solucao ficou mais compativel para reaplicar em outros CRMs, sem depender de campos especificos como `profiles.client_board_id`.

### Regra de confianca para mover etapa

- A referencia operacional atual para movimento automatico e `0.60`, ajustavel por instancia na tela de configuracao da I.A. do WhatsApp.
- A etapa `Atendimento Iniciado` usa regra especial de `0.45`, porque e de baixo risco e evita deixar lead preso em `Lead Novo` quando ja houve atendimento humano.
- Quando a confianca nao e suficiente, a IA nao força a movimentacao; ela mostra a sugestao para confirmacao manual.

### Lead Score recalibrado

Problema observado:

- Um lead em negociacao podia aparecer como `100/100 On Fire`, mesmo sem matricula fechada.
- Leads de captacao universitaria que perguntavam curso, modalidade, informacoes ou mensalidade podiam continuar com score muito baixo, porque esses sinais nao batiam nos patterns genericos de venda.

Regra ajustada:

- `100/100` fica reservado para fechamento real/matricula concluida.
- O score agora e limitado pela etapa do lead:
  - `awareness`: ate 35
  - `interest`: ate 65
  - `consideration`: ate 80
  - `decision`: ate 90
  - `negotiation`: ate 95
  - `closed_won`: ate 100
  - `closed_lost`: ate 20

Validacao feita:

- Scores antigos da UNOPAR foram recalibrados no Supabase.
- Foram verificados 51 registros de lead score.
- 9 registros foram ajustados.
- Apos a correcao, nenhum lead nao-fechado permaneceu como `100/100`.
- Em 17/05/2026, foram adicionados patterns UNOPAR para `info_request`, `course_inquiry`, `modality_inquiry` e termos de mensalidade/bolsa dentro de `price_inquiry`.
- A temperatura `Morno` passou a iniciar em `25/100`. A mudanca afeta novas analises; scores/temperaturas ja persistidos precisam de backfill se a gestao quiser reclassificar historico.
- O backfill operacional de temperatura foi disponibilizado em `POST /api/admin/backfill-lead-temperatures` com `dryRun`, filtro opcional por polo e sincronizacao para `contacts.temperature` quando houver contato vinculado.

## Playbook para replicar em outros clientes

Documento reutilizavel criado:

- `docs/melhorias-crm-validadas.md`

Uso recomendado:

1. Antes de iniciar um novo CRM, revisar o playbook de melhorias validadas.
2. Usar o modo auditoria/copiloto como primeira configuracao segura quando o cliente ainda nao quer IA respondendo.
3. Validar primeiro um WhatsApp piloto.
4. Testar QR Code, mensagens, imagens, audios, transcricao, painel de inteligencia, `Mover card` e `Ignorar`.
5. Depois expandir para os demais numeros/unidades.

## Diagnostico comercial e proposta para os 14 polos

Mensagem central para a gestao:

- o trafego traz o lead para o WhatsApp;
- o CRM mostra o que acontece depois que o lead chega;
- sem esse monitoramento, a operacao nao sabe se a perda esta no lead, no atendimento, no follow-up, na proposta, nos documentos, no pagamento ou no fechamento.

Fase 1 - diagnostico e prova dos gargalos:

- conectar os 14 WhatsApps dos polos;
- monitorar tempo de resposta, leads parados e falta de follow-up;
- identificar objecoes recorrentes como valor, modalidade, documentos e pagamento;
- comparar desempenho por polo;
- gerar auditoria e relatorio mensal para Priscila/Gabriel;
- manter a IA como auditoria silenciosa, sem responder alunos.

Fase 2 - atendimento com IA:

- depois de entender o padrao real dos atendimentos, treinar a IA para primeiro atendimento;
- qualificar o aluno, responder duvidas iniciais e reduzir tempo de espera;
- acionar humano quando precisar fechar matricula ou tratar caso especifico.

Condicao comercial proposta:

- R$ 2.500/mes;
- periodo inicial de 60 dias;
- inclui 14 WhatsApps conectados, monitoramento dos atendimentos, funil automatico de matricula, IA analisando conversas e audios, auditoria por polo, identificacao de gargalos, relatorio mensal, suporte e manutencao basica.

## Integracoes / API / Webhooks

Estado recomendado para o piloto:

- Webhooks de entrada: deixar desativado ate definir a origem automatica dos leads.
- API key: criar somente quando for integrar n8n/Make/formulario/Meta.
- Produtos/Servicos: nao cadastrar agora, a menos que seja necessario medir receita por curso/mensalidade desde o primeiro dia.

## Ciclo de ajustes finos para operacao real (16/05/2026)

Apos o board e o kanban estarem funcionais, o CRM passou por um ciclo de refinamento para o uso real com Gabriel e os vendedores.

### Confianca minima de movimentacao do funil (Brief 3)

- `stage_move_min_confidence` foi reduzido de `0.85` para `0.60` em todas as 9 configuracoes de `whatsapp_ai_config`.
- Motivo: a confianca media real das sugestoes estava em torno de `0.565`; com `0.85`, todos os leads ficavam presos em `Lead Novo`.
- A tela WhatsApp > Agente I.A. ganhou campo visual para ajustar esse valor por instancia, visivel apenas quando `stage_move_mode = auto_move`.
- Commit: `b9a496d`.

### Filtros rapidos da caixa de entrada (Brief 4)

- Os cards `Atrasados`, `Hoje`, `Sugestoes criticas` e `Pendencias` deixaram de ser apenas visuais e passam a filtrar ativamente a lista de conversas.
- Cada filtro usa criterios concretos: mais de 24h com contato, movimentadas hoje, risco alto/score abaixo de 30, sem mensagem recebida do aluno nas ultimas 48h.
- Processameto em lotes de 200 conversas para evitar erro de URL longa no PostgREST.
- Ao clicar, a lista exibe apenas as conversas do criterio com link direto `/whatsapp?conversationId=...&instanceId=...`.
- Commit: `10f5413`.

### Tabela de saude dos polos clicavel e alertas (Brief 5)

- As linhas da tabela de saude em `/audits` passaram a ser clicaveis via mouse e teclado.
- Foram adicionados badges de alerta por polo: `Desconectado`, `Sem atividade recente`, `Sem auditoria`, `Baixa captacao`.
- Constantes de limite: `INACTIVE_THRESHOLD_MS = 7 dias`, `LOW_CAPTURE_MIN_CONVERSATIONS = 10`.
- Commit: `c7a4d0e`.

### Filtro por polo no dashboard + cards adaptados (Brief 6)

- O dashboard ganhou seletor de polo/instancia ao lado do filtro de data.
- As metricas de conversas ativas e novos leads passam a respeitar o polo selecionado.
- Card `Receita (Matriculas)` removido — a UNOPAR fecha receita no sistema academico, nao no CRM.
- Card `Mensalidade Media` substituido por `Leads Quentes` usando `contact.temperature = hot`.
- Commit: `40757e4`.

### Modal de alertas do pipeline limpo (Brief 7)

- A secao `Prontos para Fechar` foi removida — conceito irrelevante para o fluxo de matricula.
- Cards de leads passam a mostrar `Parado ha X dias` em vez de `$0 • 0% probabilidade`.
- A secao `Sem Proximo Passo` virou indicador numerico e orienta a equipe a agendar retomadas no WhatsApp.
- Commit: `384b8ac`.

### Kanban adaptado para leads UNOPAR (Brief 8)

- Cards deixam de exibir o prefixo visual `WhatsApp - ` no titulo.
- Valor `$0` e nome de empresa vazio sao ocultados dos cards.
- Total da coluna `$0` nao aparece.
- Texto da barra superior mudou para linguagem de leads: `Filtrar leads`, `Meus Leads`, `Novo Lead`.
- Mensagem de coluna vazia: `Sem leads`.
- Commit: `5d10374`.

### Modal de detalhes do lead adaptado (Brief 9)

- Titulo oculta prefixo `WhatsApp - ` na exibicao, mantendo o valor bruto para edicao.
- Valor `$0` e probabilidade `0%` sao ocultados.
- Secao `Empresa (Conta)` nao aparece quando empresa esta vazia.
- Aba `Produtos` foi removida completamente — UNOPAR nao vende produto, vende matricula.
- Botao `Escrever Email` foi removido — o atendimento e 100% WhatsApp.
- Botao `Analisar Negocio` ficou em largura total.
- Label `Insights Gemini` corrigido para `Insights IA` — o CRM usa OpenAI, nao Gemini.
- Commits: `1f4c6a5` e `53943a4`.

### Contatos internos da auditoria

Estado atual (16/05/2026):

- Gabriel (Gestor dos Polos) — numero 21997894278, padrao: Gabriel.
- Saquerema Comercial — numero 5521982977192, padrao: Comercial.

Pendencia registrada para Gabriel:

- Levantar os numeros internos de cada polo (secretaria, vendedor, comercial) e cadastrar em Configuracoes > Geral > Contatos Internos da Auditoria.
- Esses numeros precisam estar cadastrados para nao aparecerem como leads na Analise Gestora e na Auditoria de Polos.
- Prioridade: antes de conectar os 5 polos novos previstos para a proxima semana.

### Guia operacional do Gabriel (Brief 16)

- A versao externa do guia permanece em `docs/guia-gabriel.html` para envio fora do sistema.
- A versao interna foi criada como rota protegida em `/guia`, acessivel dentro do CRM apos login.
- O link `Guia de uso` foi adicionado ao menu lateral do CRM, antes de `Configuracoes`, e tambem ao menu secundario usado nas navegacoes responsivas.
- O guia interno usa o tema escuro do CRM, logo em `public/icons/unopar-512.png` e conteudo em formato de manual rapido.
- O acesso inicial ao CRM segue restrito a Priscila e Gabriel; vendedores/atendentes devem ser cadastrados apenas como contatos internos dos polos quando necessario.

### Validacao como gestor temporario (18/05/2026)

- Foi criado um usuario temporario com `role = gestor` na organizacao UNOPAR apenas para teste de acesso; o usuario foi removido ao final da validacao.
- O login autenticou corretamente, carregou o profile como `gestor` e acessou as rotas protegidas principais: `/dashboard`, `/reports`, `/audits`, `/guia`, `/whatsapp`, `/contacts`, `/inbox` e `/settings`.
- `/pipeline` redirecionou para `/boards`, comportamento esperado da rota legada.
- Gestor conseguiu acessar Contatos Internos da Auditoria e ler configuracoes de IA sem receber chaves brutas.
- Gestor foi bloqueado corretamente ao tentar alterar Central de I.A., alterar conexao Evolution e rodar backfill administrativo.
- Achados corrigidos na mesma rodada:
  - Removido fallback sem login de `/api/settings/evolution`; endpoint agora exige autenticacao e escrita segue admin-only.
  - Aba/endpoint `Equipe` passaram a ser admin-only para evitar que Gabriel crie ou remova usuarios.

### Hardening da API antes da entrega (18/05/2026)

- Varredura focada em `app/api/**/route.ts` encontrou endpoints temporarios/debug e fallbacks antigos de desenvolvimento que ainda aceitavam chamadas sem sessao.
- Endpoints removidos do repositório:
  - `/api/auto-login`;
  - `/api/debug/whatsapp`;
  - `/api/debug/import-instance`;
  - `/api/test-ai-reply`.
- Rotas de conversas WhatsApp deixaram de usar `TEMPORARY: bypass auth` e `FALLBACK_ORG_ID`.
- Novo helper `lib/api/whatsappAuth.ts` centraliza autenticacao, role permitida e isolamento por `organization_id` antes de ler ou alterar dados de conversa.
- Rotas protegidas pelo helper:
  - mensagens da conversa;
  - painel de inteligencia;
  - memorias;
  - etiquetas da conversa;
  - lista/criacao de etiquetas do WhatsApp;
  - disparo manual de follow-up.
- `/api/contacts/sync-temperatures` passou a exigir sessao, `role = admin`, same-origin e filtro por `organization_id`.
- `/api/whatsapp/follow-ups/process` e `/api/admin/audit/weekly` agora falham fechado: retornam `401` quando `CRON_SECRET` nao existe ou quando o header `Authorization: Bearer [CRON_SECRET]` nao confere.
- Installer passou a falhar fechado no codigo: rotas de instalacao so ficam habilitadas quando `INSTALLER_ENABLED=true`.
- Variaveis obrigatorias de producao:
  - `CRON_SECRET`: obrigatoria para cron de follow-ups e auditoria semanal;
  - `INSTALLER_ENABLED=false`: obrigatoria apos setup concluido.
- Teste de regressao criado em `test/apiHardening.test.ts`.

### Verificacao de seguranca pos-hardening (18/05/2026)

- As rotas de webhook da Evolution API continuam separadas das rotas de conversa protegidas pelo Brief 19:
  - webhook publico de entrada: `/api/whatsapp/webhook/[instanceId]`;
  - rotas protegidas de tela/API: `/api/whatsapp/conversations/[id]/*`, `/api/whatsapp/labels` e acoes manuais de conversa.
- A rota publica de webhook respondeu `200` em producao para `GET` e tambem aceitou `POST` sem sessao com payload de healthcheck, comportamento necessario para chamadas da Evolution API.
- Nao houve mensagem real nova registrada no banco apos 16/05/2026 durante esta verificacao, entao o recebimento real pos-deploy ainda deve ser confirmado com uma mensagem de teste em um polo conectado.
- Atenção operacional: a coluna `webhook_url` em `whatsapp_instances` ainda guarda `localhost` para algumas instancias antigas. A rota correta em producao existe, mas vale reconfigurar os webhooks das instancias antes da entrega para eliminar qualquer referencia antiga.
- Em 18/05/2026 foi ajustado o endpoint `/api/whatsapp/instances/[id]/configure-webhooks` para, alem de configurar a Evolution API, persistir `webhook_url` com a URL de producao em `whatsapp_instances`.
- Instancias identificadas com `webhook_url` antigo apontando para `localhost:3001` antes da reconfiguracao: Saquarema, Rio das Ostras, Cachoeiras de Macacu, Saquarema Novo, Teresopolis e Marica.
- Teste pratico de RLS com usuario temporario em outra organizacao:
  - `whatsapp_conversations`: retornou 0 linhas da UNOPAR;
  - `whatsapp_messages`: retornou 0 linhas da UNOPAR;
  - `whatsapp_lead_scores`: retornou 0 linhas da UNOPAR;
  - `profiles`: retornou perfis da UNOPAR, porque a policy antiga `profiles_select` usava `USING (true)`.
- Foi criada a migracao `supabase/migrations/20260518033000_profiles_rls_org_isolation.sql` para corrigir `profiles_select`, usando funcao `private.current_user_organization_id()` com `SECURITY DEFINER` e filtro por `organization_id`.
- Na primeira verificacao, `profiles` foi o vazamento confirmado por SDK direto entre organizacoes. A varredura seguinte ampliou o teste para tabelas centrais do CRM e esta registrada abaixo.
- Verificacao de variaveis `NEXT_PUBLIC_`:
  - Vercel Production contem apenas `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL` e `NEXT_PUBLIC_API_URL`;
  - nenhuma chave sensivel (`SUPABASE_SERVICE_ROLE_KEY`, Evolution API, OpenAI/IA ou cron secret) esta com prefixo `NEXT_PUBLIC_`.
- Teste de regressao criado em `test/profilesRlsIsolation.test.ts`.

### Segunda varredura de seguranca RLS (18/05/2026)

- Uma nova validacao com usuario temporario em outra organizacao confirmou que as tabelas `whatsapp_*` continuavam isoladas, mas tabelas legadas do CRM ainda herdavam policies antigas da fase single-tenant.
- Vazamentos confirmados por SDK autenticado de outra organizacao antes da correcao:
  - `contacts`: retornava contatos da UNOPAR;
  - `deals`: retornava negocios da UNOPAR;
  - `boards`: retornava board da UNOPAR;
  - `board_stages`: retornava etapas da UNOPAR;
  - `activities`: retornava atividades do CRM.
- A causa era o bloco antigo da migration inicial com policies como `USING (true)` e `WITH CHECK (true)` para authenticated em tabelas centrais.
- Foi criada a migration `supabase/migrations/20260518043000_core_crm_rls_org_isolation.sql` para:
  - isolar `organizations`, `boards`, `board_stages`, `contacts`, `deals`, `activities`, `crm_companies`, `products`, `deal_items`, `tags`, `custom_field_definitions`, `leads`, `system_notifications`, `audit_logs` e `security_alerts` por `organization_id`;
  - isolar `deal_notes` e `deal_files` pela organizacao do respectivo deal;
  - isolar `ai_conversations`, `ai_decisions`, `ai_audio_notes`, `ai_suggestion_interactions` e `user_consents` por `user_id`;
  - deixar `lifecycle_stages` somente leitura para authenticated;
  - remover acesso direto de authenticated a `rate_limits`.
- Essa migration precisa ser aplicada no Supabase de producao antes da entrega final ao Gabriel. Depois da aplicacao, repetir o teste com usuario temporario de outra organizacao e confirmar `0` linhas para `contacts`, `deals`, `boards`, `board_stages` e `activities`.
- Teste de regressao criado em `test/coreCrmRlsIsolation.test.ts`.
- A mesma varredura encontrou a rota legada `/api/webhooks/reservations`, herdada do fluxo FullHouse, aceitando eventos sem validar segredo antes de usar service role. A rota foi endurecida para exigir `organization_id`, `reservation_integration_enabled = true` e `reservation_webhook_secret` valido antes de criar/alterar contatos ou atividades. No contexto UNOPAR, como reservas nao estao habilitadas, a rota passa a falhar fechado.
- Teste de regressao criado em `test/reservationWebhookHardening.test.ts`.

### Validacao de permissoes do Gabriel no backend (18/05/2026)

- Perfil real encontrado no Supabase:
  - e-mail: `gabrieldantastrabalho@gmail.com`;
  - nome: Gabriel Dantas;
  - role: `gestor`;
  - organizacao: UNOPAR (`066e7260-d3ff-4900-9604-178065213124`).
- Teste com usuario temporario `gestor` dentro da organizacao UNOPAR confirmou:
  - leitura de boards: OK;
  - leitura de conversas WhatsApp: OK;
  - deletar contato via SDK direto: ainda era permitido antes do novo ajuste;
  - editar/deletar board via SDK direto: ainda era permitido antes do novo ajuste.
- A interface ja escondia parte dessas acoes para `gestor`, mas o RLS ainda precisava bloquear a chamada direta pelo SDK.
- Foi criada a migration `supabase/migrations/20260518050000_gestor_destructive_action_rls.sql` para reforcar no banco:
  - `contacts`: `gestor` pode ler/criar/editar, mas apenas `admin` pode deletar;
  - `deals`: `gestor` pode ler/criar/editar cards do funil, mas apenas `admin` pode deletar;
  - `boards` e `board_stages`: `gestor` pode ler, mas apenas `admin` pode criar/editar/deletar estrutura do funil.
- Ajustes de UI no mesmo ciclo:
  - `PipelineView` passou a ocultar exclusao de board para nao-admin;
  - `DealDetailModal` passou a ocultar exclusao de negocio para nao-admin.
- Essa migration precisa ser aplicada no Supabase de producao. Depois da aplicacao, repetir o teste de gestor temporario e confirmar:
  - continua lendo `boards` e `whatsapp_conversations`;
  - `delete contacts` retorna 0 linhas;
  - `update/delete boards` retorna 0 linhas;
  - `delete deals` retorna 0 linhas.
- Teste de regressao criado em `test/gestorBackendRlsPermissions.test.ts`.

Validacao final apos aplicar a migration em producao:

- Sessao de teste criada via magic link administrativo para `gabrieldantastrabalho@gmail.com`, sem alterar a senha do Gabriel.
- Perfil autenticado: Gabriel Dantas, role `gestor`, organizacao UNOPAR.
- SELECT continuou funcionando normalmente:
  - `contacts`: retornou dados da propria organizacao;
  - `deals`: retornou dados da propria organizacao;
  - `boards`: retornou dados da propria organizacao;
  - `board_stages`: retornou dados da propria organizacao.
- Acoes bloqueadas para `gestor`:
  - `DELETE contacts`: bloqueado, 0 linhas afetadas (`PGRST116` ao exigir `.single()`);
  - `DELETE deals`: bloqueado, 0 linhas afetadas (`PGRST116`);
  - `INSERT boards`: bloqueado por RLS (`42501`);
  - `UPDATE boards`: bloqueado, 0 linhas afetadas (`PGRST116`);
  - `DELETE boards`: bloqueado, 0 linhas afetadas (`PGRST116`);
  - `INSERT board_stages`: bloqueado por RLS (`42501`);
  - `DELETE board_stages`: bloqueado, 0 linhas afetadas (`PGRST116`).
- Acoes permitidas para `gestor`:
  - `INSERT contacts`: OK;
  - `UPDATE contacts`: OK.
- Pos-validacao: todos os registros temporarios `ZZZ RLS Gabriel...` foram removidos de `contacts`, `deals`, `boards` e `board_stages`.
- Conclusao: permissoes do Gabriel estao corretas para entrega. Ele consegue operar leitura/contatos/funil, mas nao consegue executar acoes destrutivas ou alterar estrutura do board, nem pela interface nem pelo SDK direto.

### Check de entrega na segunda-feira (18/05/2026)

- Producao verificada em `https://zapcrm-universidade.vercel.app`:
  - `/login` respondeu `200`;
  - `/guia` redirecionou para `/login`, comportamento esperado para rota protegida;
  - Vercel informou deploy de producao `Ready`.
- Gabriel confirmado no Supabase:
  - e-mail: `gabrieldantastrabalho@gmail.com`;
  - nome: Gabriel Dantas;
  - role: `gestor`;
  - organizacao: UNOPAR.
- Instancias WhatsApp:
  - total: 9;
  - conectadas: 8;
  - webhooks com URL incorreta: 0;
  - pendencia operacional: `São Pedro - WhatsApp` continua desconectado.
- Conclusao da checagem: sistema pronto para Gabriel usar em producao. A pendencia de Sao Pedro nao bloqueia o CRM, mas esse polo nao recebera/analisara novas mensagens enquanto nao for reconectado.

## Deploys e commits relevantes

Commits principais desta etapa:

- `eb03387` - Corrige schema de geracao de board por IA.
- `cd8ccf4` - Ajusta cron da Vercel para plano Hobby.
- `618f4e4` - Ajustes do fluxo de auditoria do piloto UNOPAR.
- `26ee0d0` - Ajusta textos da Caixa de Entrada para o piloto.
- `4e08cfa` - Refina texto do status do funil no dashboard.
- `770058b` - Corrige corte de labels no grafico do funil.
- `839d6cc` - Alinha textos do assistente interno ao CRM de matriculas.
- `2e7e68a` - Adiciona opcao `gpt-5-mini`.
- `ce93471` - Adiciona favicon/metadata CRM Unopar.
- `e65b365` - Usa a logo oficial UNOPAR no favicon.
- `da5fbd2` - Eleva o fluxo UNOPAR para o padrao Clara com IA copiloto.
- `6fd6f65` - Torna relatorios UNOPAR mais resilientes.
- `70ffa7c` - Clarifica metricas diarias no dashboard UNOPAR.
- `2156767` - Atualiza estado de implantacao do CRM UNOPAR.
- `45663d3` - Registra e-mail da conta Supabase da UNOPAR.
- `f911fae` - Adiciona controles operacionais da auditoria UNOPAR.
- `05ae4c0` - Evita timeout no backfill de transcricao de audios.
- `ea39ee8` - Escaneia audios pendentes diretamente.
- `a911e6a` - Explica falhas de midia antiga/indisponivel.
- `bafc673` - Mostra audios restantes para tentar transcricao.
- `39dfd0c` - Ignora historico antigo importado no backfill de audios.
- `c60f50a` - Corrige renderizacao de midias via proxy.
- `940bff9` - Torna acoes de sugestao de etapa mais confiaveis.
- `9c9004b` - Ajusta politica de auto-move por confianca.
- `568ab57` - Mantem acoes de etapa compativeis entre schemas de clientes.
- `86a4dfe` - Recalibra lead score por etapa do funil.
- `7e27844` - Adiciona analise de PDFs do WhatsApp e leitura de entrada do trafego pago.

Commits do ciclo de ajustes de 16/05/2026:

- `b9a496d` - Reduz threshold de confianca para movimentacao do Kanban de 0.85 para 0.60.
- `10f5413` - Ativa filtros rapidos reais na caixa de entrada.
- `c7a4d0e` - Torna tabela de saude dos polos clicavel e adiciona alertas operacionais.
- `40757e4` - Adiciona filtro por polo no dashboard e substitui card de receita por Leads Quentes.
- `384b8ac` - Limpa modal de alertas do pipeline para contexto UNOPAR.
- `5d10374` - Adapta cards do Kanban para leads UNOPAR (prefixo, valor, linguagem).
- `1f4c6a5` - Adapta modal de detalhes do lead para UNOPAR (titulo, valor, probabilidade, empresa, aba, email).
- `53943a4` - Corrige label de IA de "Insights Gemini" para "Insights IA".

Ultimo deploy conferido:

- URL principal: https://zapcrm-universidade.vercel.app/dashboard
- Status: Ready
- Target: Production
- Conferido em: 16/05/2026

## Pendencias para o proximo passo

Estado em 16/05/2026:

- 9 instancias cadastradas, 8 conectadas, 1 desconectada (Sao Pedro - WhatsApp).
- 5 polos novos previstos para conexao na semana de 19/05/2026.
- CRM esta refinado e pronto para uso real com Gabriel.

Proximos passos em ordem de prioridade:

1. **Gabriel**: levantar e cadastrar numeros internos de cada polo em Configuracoes > Geral > Contatos Internos da Auditoria (secretaria, vendedor, comercial) para nao poluir a Analise Gestora.
2. Reconectar Sao Pedro - WhatsApp.
3. Conectar os 5 polos novos via link publico de QR Code.
4. Acompanhar novas transcricoes de audios recentes; nao reprocessar historico antigo fora da janela operacional de 30 dias.
5. Validar a movimentacao automatica do Kanban em conversas com confianca acima de 0.60.
6. Rodar auditoria por polo depois que cada WhatsApp tiver historico suficiente.
7. Validar com Gabriel o guia interno em `/guia` e ajustar a linguagem conforme o uso real.
8. Gerar o primeiro relatorio mensal comparando polos, tempos de resposta, gargalos e oportunidades.
