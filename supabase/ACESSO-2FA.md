# Login em dois fatores: operação, emergência e reversão

## Como funciona
Senha, depois o código de seis dígitos do autenticador. Primeira ativação e perda do celular usam o mesmo caminho:
senha, código enviado ao e-mail oficial (10 min, uso único, 5 tentativas), QR Code novo e código do aplicativo.
Quem decide é o banco (`private.is_app_admin`); a tela só conduz. A exigência liga sozinha quando a primeira ativação termina.

Limites: 3 pedidos de código por hora; 10 códigos errados em 24 h bloqueiam a recuperação por até 24 h (o login normal continua).
O serviço de e-mail gratuito do Supabase tem limite próprio por hora e só envia a membros da organização do projeto.

## Emergência (perdeu o celular e o e-mail não chega)
No painel do Supabase, SQL Editor, com o login do Supabase:

    update private.mfa_config set exigido = false;

O login volta a aceitar só a senha. Se a tela ainda pedir o código, remova o autenticador antigo:

    delete from auth.mfa_factors where user_id in (select user_id from public.app_admins);

Entre e ative de novo; a exigência volta sozinha ao terminar.

## Reversão completa
1. Rodar `migrations/20261223090000_autenticacao_2fa.rollback.sql` (a tela nova continua entrando, só com a senha).
2. Publicar de novo a versão anterior (branch de restauração ou Instant Rollback na Vercel).
3. Só se alguma integração antiga precisar: republicar os arquivos de `functions/legado-desativado/anterior/`.

Nesta ordem ninguém fica sem acesso: a tela antiga não sabe pedir o código e não entra enquanto o banco exigir o segundo fator.

## Testes
`tests/acesso/preparar.sh`, `servidor_teste.py`, `tela.py`, `reversao.py` (simulador fiel ao código da v2.200.0, não o serviço real).
