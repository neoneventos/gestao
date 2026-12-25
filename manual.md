# Manual do Gestão Neon

Sistema próprio da Neon Escola de Música (São Bernardo do Campo) para a gestão de eventos e a gestão administrativa. Endereço: neoneventos.github.io/gestao. Funciona no computador; a versão para celular ainda não existe.

## Acesso e login
- O acesso é só por convite. Quem cadastra pessoas é o Administrador, em Sistema › Configurações › Adicionar usuário (nome, e-mail, função e perfil). Depois o Administrador cria o mesmo e-mail no Firebase (Authentication › Usuários).
- Primeiro acesso: na tela de login, digite o e-mail e clique em "Esqueci minha senha / primeiro acesso". Chega um e-mail com um link para criar a senha (olhe também no spam).
- Se aparecer "Seu login ainda não foi liberado", o login existe, mas a pessoa ainda não foi cadastrada em Configurações. Peça ao Administrador.
- Se aparecer "Seu acesso está desativado", o Administrador desativou o acesso.
- Para sair, use o botão "Sair" no canto superior direito.

## Perfis e permissões
- Administrador: acesso total, inclusive usuários, permissões, datas de eventos, modelo de tarefas e Lixeira.
- Gestor: toca eventos, tarefas e inscrições; vê financeiro, alunos e o registro de ações. Não muda datas de eventos, prazos nem responsáveis das tarefas.
- Recepção: cuida de inscrições e pagamentos; marca como feitas e anota as próprias tarefas (por exemplo, as da Secretaria); vê eventos e alunos; não vê financeiro.
- Cada módulo tem três níveis: Nenhum (o módulo some do menu), Ver (só consulta) e Editar.
- O Administrador pode ajustar o nível de um módulo para uma pessoa específica em Configurações › Permissões por módulo. Ajustes aparecem marcados.
- As permissões valem no banco de dados, não só na tela.

## Navegação
- Ao explicar um caminho, use sempre o caminho completo como aparece na tela: grupo do menu › item do menu › aba. Exemplo: Gestão de eventos › Eventos › aba Lixeira.
- O menu lateral tem três grupos: Gestão de eventos (Painel, Eventos, Tarefas, Cronograma, Inscrições, Painel financeiro), Gestão administrativa (Painel, Alunos e turmas, Retenção 2026, Retorno da Secretaria, Ponto) e Sistema (Registro de ações, Configurações). Itens "em breve" ainda não existem.
- Menu recolhível: no rodapé do menu, "« Recolher menu" deixa só os ícones; "»" abre de novo. Passando o mouse num ícone aparece o nome. A escolha fica salva no navegador.
- Voltar: clicar com o botão esquerdo e o direito do mouse ao mesmo tempo volta para a tela anterior (como no Emusys). Se houver uma ficha lateral aberta, o primeiro gesto fecha a ficha. O botão voltar do navegador também funciona.
- Tema claro ou escuro: botão de lua no topo.
- Quanto tempo cada coisa leva para aparecer:
  - As telas se atualizam sozinhas, sem recarregar a página. O indicador verde "ao vivo", no topo, mostra que isso está ligado.
  - O que alguém salva em Eventos e Tarefas (tarefa feita, local, anotação, novo evento) aparece na hora para todos que estão com a tela aberta. O Registro de ações também.
  - Se você estiver com uma ficha aberta ou digitando, a tela espera você terminar para se atualizar, para não perder o que está escrevendo.
  - Dados do Emusys: até 1 hora (sincronização de hora em hora); a tela confere a cada 5 minutos se chegou dado novo.
  - Planilhas do OneDrive (Retenção 2026 e Financeiro): até 10 minutos depois de salvar a planilha; a tela da Retenção confere a cada 3 minutos.
  - Novas versões do próprio sistema (telas e funções novas): até 10 minutos depois de publicadas. Recarregue com Cmd+Shift+R (Mac) ou Ctrl+Shift+R (Windows).
- Se algo que você salvou não aparece: confira se apareceu a mensagem "Salvo" e, em último caso, recarregue a página. Se aparecer uma mensagem "Não foi possível salvar", a alteração não foi gravada; normalmente é falta de permissão para aquela ação.

## Eventos (menu: Gestão de eventos › Eventos)
- A tela Eventos tem as abas "Visão geral", "Modelo e papéis" e, para o Administrador, "Lixeira".
- Visão geral: cartões de cada evento (dias que faltam, local, andamento das tarefas, próxima tarefa), indicadores, Central de alertas e Linha do tempo do ano.
- Eventos de 2027 cadastrados: Neon Festival (20/06), Recital de Gala (26/09), Vídeo Clipe Kids (lançamento online; gravações no 1º semestre) e Espetáculo Neon (28/11). As datas oficiais são as que estão no sistema.
- Novo evento (só Administrador): em Gestão de eventos › Eventos, botão "+ Novo evento", no canto superior direito. Escolha nome, tipo, data, período de inscrição (opcional), local e observações. Tipos: Festival, Recital, Espetáculo, Videoclipe e Outro.
- Passo a passo para workshop ou evento menor: Gestão de eventos › Eventos › botão "+ Novo evento" › escreva o nome › em Tipo, escolha "Outro" › preencha a data › no campo "Antecedência (dias de preparação)" coloque quantos dias faltam para o evento (por exemplo, 45) › datas de inscrição só se houver inscrição › botão "Criar evento".
- Tipo Outro serve para workshop, oficina, show externo e eventos menores: cria uma lista enxuta de tarefas básicas e encolhe os prazos para a antecedência informada (por exemplo, 45 dias de preparação). Sem datas de inscrição, as tarefas de inscrição não são criadas.
- No Videoclipe, a data do evento é o lançamento, e existe um campo "Gravação". As tarefas de produção ficam sem prazo até a gravação ser marcada.
- Página do evento: clique no cartão. Abas: Tarefas, Onde paramos e Dados do evento. O botão "‹ Eventos" volta para a lista.
- Dados do evento: nome, situação (Planejamento, Inscrições abertas, Produção, Realizado, Cancelado), data, local, abertura e fechamento das inscrições, gravação (videoclipe), meta de lucro e observações. Datas e nome só o Administrador muda. Local, situação, meta e observações quem tem Editar em Eventos muda.
- Mudar uma data recalcula sozinho os prazos das tarefas ligadas a ela. Tarefas com prazo ajustado à mão (marcadas com ✎) não mudam.
- Onde paramos: registro curto de cada passo do evento (por exemplo, "liguei para o teatro, retornam sexta"), com quem escreveu e quando. Serve para qualquer pessoa continuar o trabalho de onde parou. Registros não podem ser editados nem apagados.
- Cancelar um evento: mude a situação para Cancelado; ele sai dos alertas.

## Tarefas
- Cada evento recebe as tarefas do modelo, separadas em 8 fases: 0 Definição, 1 Planejamento, 2 Inscrições, 3 Repertório e formações, 4 Ensaios e produção, 5 Semana do evento, 6 Dia do evento, 7 Pós-evento.
- O prazo de cada tarefa é contado a partir de uma âncora: a data do evento, a abertura das inscrições, o fechamento das inscrições ou a gravação. Exemplo: "D-120" é 120 dias antes do evento.
- Tarefas de definição (formato, local, orçamento, preço, tabela da equipe, visita técnica, confirmação do local e reunião de alinhamento) precisam ficar prontas antes de abrir as inscrições. Quando as inscrições abrem cedo, o prazo delas é puxado para antes da abertura.
- Marcar como feita: clique na caixinha ao lado da tarefa. Clicar de novo reabre.
- Detalhes da tarefa: clique no nome. Dá para mudar a situação (A fazer, Em andamento, Feita, Não se aplica) e escrever uma anotação. Prazo, papel, responsável, título e fase só o Administrador muda.
- Tarefa que não serve para aquele evento: clique no nome da tarefa e, no campo "Situação", escolha "Não se aplica". Esse é o caminho recomendado; excluir a tarefa é só para o Administrador.
- Nova tarefa: na aba Tarefas do evento, botão "+ Tarefa" (quem tem Editar em Tarefas).
- Responsável: por padrão é a pessoa do papel da tarefa (definida em Modelo e papéis). O Administrador pode colocar um responsável específico numa tarefa.
- "Só as minhas" e "Minhas tarefas" reconhecem a pessoa pelo primeiro nome e por apelido: um papel escrito "Ju e Isa" aparece para a Juliana e para a Isabela.
- Tela Tarefas (menu): todas as tarefas de todos os eventos, com filtros Atrasadas, Próximos 7 dias, Próximos 30 dias, Todas abertas e Feitas, por papel, por evento e "Só as minhas".
- Tarefa atrasada aparece com selo vermelho e uma marca vermelha na lateral da linha.

## Modelo e papéis
- Para abrir: Gestão de eventos › Eventos › aba "Modelo e papéis".
- Papéis: Direção executiva, Direção de eventos, Pedagógico, Administrativo e Secretaria. Cada papel tem uma pessoa definida, usada como responsável padrão das tarefas.
- Modelo de tarefas: título, prazo em dias (negativo = antes da âncora), âncora e papel de cada tarefa do modelo. Mudanças no modelo valem para eventos criados depois; não mudam eventos já criados.
- Só o Administrador altera papéis e modelo.

## Central de alertas
Atualiza sozinha e avisa antes de algo estourar. Clicar num alerta leva ao lugar certo. Alertas possíveis:
- Tarefas atrasadas em um evento. O que fazer: clique no alerta para abrir as tarefas do evento, conclua ou atualize a situação de cada uma e anote o motivo do atraso na própria tarefa.
- Local ainda não definido perto do prazo. O que fazer: quando o local for fechado, preencha o campo "Local" em Dados do evento; enquanto isso, registre as tentativas em "Onde paramos".
- Data de gravação do videoclipe não definida.
- Meta de lucro não registrada perto da abertura das inscrições (é só um aviso; não bloqueia nada).
- Abertura ou fechamento das inscrições em mês de férias (janeiro ou julho).
- Inscrições que fecham antes de abrir, ou pouco tempo entre fechar as inscrições e o evento.
- Tarefas sem responsável, ou papéis sem pessoa definida.
- Prazos fora de ordem: tarefas de definição caindo depois da abertura das inscrições. O Administrador corrige com um clique no alerta.
- Reta final junto com outro evento: ensaios e produção de dois eventos ao mesmo tempo.
- Inscrições abertas durante a reta final de outro evento: a Secretaria cuida das duas frentes ao mesmo tempo.
- Semana carregada: muitas tarefas do mesmo papel na mesma semana, em eventos diferentes. O que fazer: clique no alerta, que abre a tela Tarefas filtrada naquela semana; veja o que dá para adiantar; peça ao Administrador para redistribuir responsáveis (abrindo a tarefa e mudando o campo "Responsável") ou ajustar prazos; registre a combinação em "Onde paramos" do evento.

## Linha do tempo
- Cada linha é um evento, em ordem de data. O tempo corre da esquerda para a direita.
- Barra clara: período de trabalho, da primeira tarefa até o evento. Barra média: inscrições. Barra escura: reta final (cerca de 4 semanas de ensaios e produção). Losango: dia do evento (no videoclipe, o lançamento). Linha vermelha tracejada: hoje.
- Barras escuras de eventos diferentes que se encostam indicam choque de equipe.

## Lixeira (só Administrador)
- Para abrir a Lixeira: no menu lateral, clique em Gestão de eventos › Eventos e depois na aba "Lixeira", ao lado das abas "Visão geral" e "Modelo e papéis". A aba só aparece para o Administrador. A Lixeira não é um item do menu lateral.
- Excluir evento: Gestão de eventos › Eventos › clique no cartão do evento › aba "Dados do evento" › botão "Excluir evento", no canto inferior esquerdo. Excluir tarefa (só Administrador): clique no nome da tarefa › botão "Excluir" no rodapé da ficha.
- Restaurar: na aba Lixeira, botão "Restaurar" na linha do item.
- Nada é apagado de verdade: o item vai para a Lixeira, com quem excluiu e quando, e volta com "Restaurar". Um evento restaurado volta com as tarefas dele.
- Edições comuns (mudar data, local, situação) não têm botão de desfazer; o Registro de ações mostra o valor antigo e o novo para refazer à mão.

## Painel financeiro (Gestão de eventos › Painel financeiro)
- Mostra o painel financeiro dos eventos, alimentado pela planilha "Controle Financeiro Eventos 2026" no OneDrive. Atualiza sozinho a cada 10 minutos. Pontos de atenção da planilha aparecem no próprio painel.
- "Abrir em tela cheia" abre o painel numa aba nova.
- Só aparece para quem tem Ver ou Editar em Financeiro.
- Os números ficam protegidos: só abrem com login no Gestão Neon e permissão de Financeiro, inclusive na tela cheia. Quem abre o link da tela cheia sem estar logado cai direto na tela de login e, depois de entrar, volta para o painel. O painel só mostra os números; o controle financeiro em si continua sendo feito na planilha.

## Painéis (um em cada grupo do menu)
- Existem dois painéis: Gestão de eventos › Painel (painel de eventos) e Gestão administrativa › Painel (painel administrativo). Depois do login, o sistema abre no último painel que você usou.
- Os indicadores são clicáveis e levam à tela de cada um. A lista "Precisa de atenção" junta o que pede ação naquela área; clique numa linha para ir ao lugar certo.
- Painel de eventos: próximo evento (contagem regressiva), alertas de eventos, tarefas (atrasadas e que vencem em 7 dias), resultado dos eventos de 2026 (só para quem tem Financeiro), "Minhas tarefas" (suas tarefas atrasadas e das próximas 3 semanas; se não houver nenhuma nessa janela, mostra as próximas 5), andamento de cada evento e resultado de 2026 por evento. O resultado vem da planilha Controle Financeiro Eventos 2026.
- Painel administrativo: alunos ativos, matrículas, Neon × Domicílio, alunos que pedem atenção, permanência da retenção, cadastros a revisar, resumo da retenção do semestre e aniversariantes do mês.

## Alunos e turmas
- Dados vêm do Emusys, só leitura. A sincronização roda de hora em hora. Para mudar dados de um aluno, use o Emusys.
- Abas: Visão geral, Alunos (lista com busca e filtros), Professores (carga de cada um; para quem não é Administrador, a aba se chama Agenda e salas e mostra também as salas), Atenção (frequência baixa, faltas seguidas, não vai renovar, trancados), Aniversariantes e Revisar cadastro (data de nascimento vazia ou improvável).
- Clicar num aluno abre a ficha lateral com cursos, horários, professor, sala e presença nas últimas aulas.
- Frequência: usa as últimas 8 aulas com chamada, dentro de 56 dias. O Emusys marca "ausente" sozinho quando ninguém faz a chamada; por isso a ausência só conta como falta se o professor fez chamada naquele dia. Faltas justificadas e aulas canceladas não contam. "Pede atenção" é um sinal para conferir com o professor, não uma certeza.
- Na aba Atenção, a coluna Contato da Secretaria mostra a situação do aluno na planilha de Retenção. "Falar primeiro" reúne quem está em risco de saída, sem contato no 2º semestre, aguardando retorno ou fora da lista; "Já contatados" reúne os demais. Para mudar a situação, atualize a planilha.

## Retenção 2026
- Dashboard da planilha "Lista de Alunos - Retenção 2026" da Secretaria (OneDrive), lida a cada 10 minutos. Não altera a planilha.
- Escolha o período (2º semestre, 1º semestre ou Ano todo) na caixa à direita do cabeçalho.
- Mostra situação dos contatos, satisfação (notas de 0 a 10 e índice), por professor, comparação entre semestres, cruzamento com o Emusys e listas de ação.
- Permanência: porcentagem da lista que não saiu. Verde a partir de 95%, amarelo de 90% a 94%, vermelho abaixo de 90%.
- Mensalidades só aparecem para quem tem Financeiro.
- Pontos de atenção na planilha: no fim da página, com nível (Erro, Atenção, Padronização), aba, linha, coluna e como corrigir. Corrigido na planilha, o ponto some em até 10 minutos.
- Para a planilha continuar sendo lida, não mude os títulos das colunas.
- "Abrir em tela cheia" abre o dashboard numa aba nova, sem o menu.

## Registro de ações (Sistema)
- Mostra quem fez o quê, quando, como era e como ficou. Gravado com o horário do servidor; ninguém edita nem apaga. Tem filtros por pessoa e módulo.

## Configurações (Sistema)
- Usuários: adicionar, mudar perfil, ativar ou desativar acesso. Sempre precisa sobrar ao menos uma pessoa ativa com Configurações = Editar.
- Permissões por módulo: matriz de pessoas × módulos.

## Assistente
- O assistente responde dúvidas de uso do sistema com base neste manual. Ele não tem acesso a nenhum dado (alunos, tarefas, valores).
- Não escreva nomes ou dados de alunos no chat. Mensagens com nomes de alunos, CPF, telefone ou e-mail são bloqueadas antes de sair do computador.
- Para dúvidas que o manual não cobre, fale com o Jefferson (Direção de eventos), responsável pelo sistema.

## Aparência (claro, escuro e Neon)
- O botão com a lua, no topo à direita, alterna entre três modos: claro → escuro → Neon → claro.
- O Modo Neon é só visual, inspirado na marca: fundo azul-noite, cartões com borda de luz e números finos. Não muda dados nem permissões.
- A escolha fica guardada no computador de cada pessoa; o padrão é o claro. O Painel financeiro mantém o visual próprio.

## Ocupação das salas
- Só o perfil Administrador vê. Mostra os horários livres nas salas da sede (Estúdio e Salas 1, 2 e 3), com as aulas do Emusys lidas uma vez por dia, de manhã cedo.
- Semana normal: a grade fixa das matrículas ativas, a ocupação de cada sala, os maiores espaços vazios e quanto renderia encher parte deles.
- Por data: semana ou mês de verdade, com reposições, experimentais e canceladas. Clicar num horário mostra sala por sala.
- Ajustes e reservas: horário de funcionamento, valor de um horário, meta e reservas. As reservas de horário do Emusys (ensaios, locações) não vêm sozinhas: precisam ser lançadas aqui.
- O valor em dinheiro é uma estimativa, com um aluno por horário, antes de pagar professor e custos.

## Ponto
- Só o perfil Administrador vê. É um controle interno de entrada e saída da recepção, em teste. Não é um ponto eletrônico homologado.
- O registro é feito no celular da escola, no aplicativo Ponto Neon: a pessoa toca no nome, confere se é Entrada ou Saída e digita a senha dela. Sem internet, o registro fica salvo no celular e é enviado sozinho quando a internet voltar.
- Aba "Hoje": quem já chegou e os dias que precisam de correção.
- Aba "Mês": os horários de cada dia, as horas trabalhadas e a diferença para a escala. O intervalo não é registrado: a conta desconta o combinado na escala. Diferenças de até 5 minutos por registro e 10 no dia não contam.
- Para corrigir um dia, clicar em Corrigir, mudar ou incluir o horário, ou marcar uma ocorrência (feriado, férias, atestado, falta), e escrever o motivo. O registro original do celular continua guardado e a correção fica no Registro de ações.
- Aba "Folha para assinar": escolher o mês e a pessoa (ou todas) e clicar em Imprimir. Sai uma página A4 por pessoa, com espaço para assinatura.
- Aba "Equipe e escala": cadastrar pessoas e senhas, montar a escala com rodízio de semanas e preencher os dados da escola que saem na folha. Quem esquecer a senha precisa de uma nova: o sistema não guarda a senha.
- Cópia de segurança: uma planilha do Google ("Ponto Neon") copia os registros e as correções a cada hora, e uma vez por dia, entre 23h e meia-noite, um Excel atualizado vai para o OneDrive da escola. As duas são só para consulta: o que for mudado nelas não volta para o sistema, e as correções são feitas na página Ponto.

## Retorno da Secretaria (Gestão administrativa › Retorno da Secretaria)
- Só aparece para o perfil Administrador (diretoria). Os outros perfis não veem nem o menu.
- No topo: custo anual, ponto de equilíbrio, matriculados e leads. Depois: quanto cada uma gera por mês (matrículas, receita gerada, o que fica com a escola, custo, sobra e lucro %) com o mínimo e a meta, o quadro mês a mês, a resposta de "A Secretaria se paga?", leads por mês, leads que viraram matrícula e quanto o lead espera. Os valores por pessoa são estimativa, porque as duas costumam atuar no mesmo aluno.
- No quadro "Quanto cada uma gera por mês" há o campo "Lucro desejado por mês, por pessoa". Ao mudar o valor, a meta de matrículas recalcula na hora, só para quem está vendo. "Salvar para a diretoria" torna o valor a meta de todos os Administradores e fica no Registro de ações.
- "Mês a mês" mostra as matrículas de cada uma, a sobra do mês e se as duas juntas bateram o mínimo. O mínimo pode ser mudado para simular e não fica salvo. O mês é o da chegada do lead, então os meses recentes ainda podem subir.
- Em "Ver detalhes" (clicar para abrir) ficam: atuação no CRM, horários de chegada, quem faz o quê, leads por pessoa, motivos de arquivamento e as premissas da conta.
- Atualiza sozinho uma vez por dia, por volta das 6h da manhã.
- O valor de vida do aluno (LTV) é calculado do Emusys todo dia: a média do que pagaram os alunos que saíram nos últimos 12 meses.
- No ano em andamento, as comparações usam o mesmo período dos outros anos (até o dia de ontem). "A Secretaria se paga?" compara sempre com o último ano sem a Secretaria e só dá resposta depois de 90 dias do ano.
- O quadro "Quando os leads chegam pela Ana" mostra, por dia da semana e hora, os leads registrados pela IA, e quanto chegou em cada turno ou fora do expediente. Lead cadastrado pela equipe não entra, porque o horário é o do cadastro.
- "Atuação no CRM", "Quem faz o quê" e "Quanto o lead espera" vêm do histórico do CRM do Emusys. Esses três estão em teste (selo TESTE) e não atualizam sozinhos: cada varredura vale 30 dias, e o aviso acima deles mostra a data da última, a da próxima e se já venceu (verde = em dia, laranja = faltam 7 dias ou menos, vermelho = vencido).
