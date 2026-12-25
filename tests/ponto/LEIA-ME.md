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

## Aplicativo instalável (PWA)

- Ícones: `python3 tests/pwa/gerar_icones.py` gera todos os tamanhos a partir do arquivo mestre `assets/marca/monograma-ms.svg`.
  Se trocar um ícone, troque também o nome do arquivo (o Chrome trata o endereço do ícone como permanente).
- Testes: `python3 tests/pwa/servir.py . 8202 &` (servidor com os cabeçalhos do vercel.json) e, com o ambiente de dev no ar,
  `python3 tests/pwa/pwa.py`.
- Versão: a mesma em `js/core.js`, nos `?v=` do `index.html` e em `VERSAO` do `sw.js` (o teste confere).

## Planejamento Estratégico e despesas recorrentes

- Contas: `node tests/estrategia.test.js`.
- Rotina do banco, numa base vazia: `psql -v ON_ERROR_STOP=1 -d <base> -f tests/sistema/recorrentes.sql`.
- Telas: `python3 tests/sistema/planejamento.py`, com o servidor de testes ligado. Ele instala a rotina no Postgres local e devolve a base como estava.
