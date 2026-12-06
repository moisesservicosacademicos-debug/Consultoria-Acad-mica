# Ponto e Horas · testes e ambiente de desenvolvimento

Tudo aqui usa um Postgres local e dados 100% fictícios. Nada toca o Supabase de produção.

## Banco (30 cenários)

```sh
createdb ponto_dev
psql -d ponto_dev -f tests/ponto/ambiente.sql -f supabase/migrations/20261206120000_ponto_horas.sql -f tests/ponto/cenarios.sql
```

`ambiente.sql` imita o mínimo do Supabase (auth.uid, administrador, base oficial com dois alunos fictícios).

## Motor de cálculo (28 verificações)

```sh
node tests/ponto/motor.test.js
```

## Sistema no navegador (38 verificações)

```sh
npm i pg                      # numa pasta fora do repositório; use NODE_PATH para apontar para ela
PGPASSWORD=... node tests/ponto/servidor-dev.js      # http://127.0.0.1:8099 · senha de teste: senha-teste
python3 tests/ponto/e2e.py /tmp/prints               # Playwright (computador e celular)
```

Recrie o banco antes de cada rodada do `e2e.py`. O servidor de desenvolvimento serve os mesmos arquivos do sistema e
troca só a conexão (`window.CA_API`). Para simular falha de rede: `/__teste/rede?modo=perder-resposta` ou `modo=cair`.
