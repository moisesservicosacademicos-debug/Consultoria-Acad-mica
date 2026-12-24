# Sistema da Consultoria Acadêmica

Aplicativo web estático (HTML, CSS e JavaScript puro, sem compilação) publicado na Vercel, com dados no Supabase.
Responda e documente em português do Brasil.

## Protocolo permanente de qualidade

Determinação do proprietário, de 24/12/2026. Vale para **toda** alteração, sem que ele precise pedir uma varredura depois.
Escrever o código não encerra a tarefa: ela só termina com os testes executados e o resultado informado.

### Antes
- Identificar a versão estável em produção (`VERSAO` em `sw.js`, ramo `main`) e criar o ramo `restauracao-<versão>`.
- Trabalhar em ramo próprio. Levantar dependências e impactos.
- Registrar a referência de funcionamento e de desempenho da versão atual.

### Durante
- Alterações pontuais e justificadas. Preservar o que funciona; sem refatoração nem redesenho não pedidos.
- Tratar erros de rede, gravação e conflito entre aparelhos.
- Criar ou ampliar o teste automatizado do que foi alterado.

### Depois
- Rodar `bash tests/validar.sh` (sintaxe, travas, cálculos, regras de aviso e testes de tela).
- Conferir console, requisições, computador e celular (390 e 412 px; o proprietário usa um Poco F7), claro e escuro.
- Conferir login, 2FA, saída, permissões, cache, atualização de versão e PWA quando a mudança puder afetá-los.
- Comparar o desempenho antes e depois. Corrigir o que aparecer dentro do escopo e repetir os testes.
- Relatório: versão anterior e nova, o que mudou, arquivos, testes executados e resultados, problemas corrigidos, desempenho,
  banco e segurança, limitações e reversão. Separar implementado, testado, publicado e confirmado. Nunca inventar resultado.

## Limites
- **Publicar em produção só com autorização expressa do proprietário para aquela versão.** Antes, entregar a prévia.
- Depois de publicar, comparar os arquivos no ar com os validados.
- Banco: sem mudança de tabela, política RLS, função, permissão ou configuração sem autorização específica, com justificativa,
  riscos, impacto e reversão. Em produção, consultas só de leitura.
- Nunca usar, alterar ou expor dados reais em testes. Usar a base fictícia (`tests/sistema/base_ficticia.py`).
- Não enfraquecer autenticação, 2FA, sessão, inatividade ou validações. Não migrar a região do Supabase nem mudar a Vercel sem pedido.
- Preservar a identidade visual, a abertura e as animações aprovadas.

## Versão
- Toda mudança publicada altera o número em `sw.js`, `js/core.js` e `index.html`. `node tests/guarda.mjs` acusa divergência.
- Recurso aprovado ou removido entra nas listas `APROVADOS` e `REMOVIDOS` de `tests/guarda.mjs`.

## Central de notificações
- Cada módulo é uma fonte em `CA.fontesNotif` (`js/notify.js`). Módulo novo entra como fonte nova, sem mexer nas outras.
- O aviso nasce do registro e nunca é gravado; só as marcas de leitura ficam na base. Lida não é concluída.
- As regras são espelhadas em `supabase/functions/push-notify/index.ts` (aviso no celular). Mudou uma, mude a outra e publique as duas.
- Valores em dinheiro não vão no aviso do celular, que aparece na tela bloqueada.
