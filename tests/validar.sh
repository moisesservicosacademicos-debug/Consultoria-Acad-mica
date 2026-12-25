#!/usr/bin/env bash
# Validação obrigatória de toda atualização (ver CLAUDE.md).
#   bash tests/validar.sh --rapido   sintaxe, travas, cálculos e regras de aviso (segundos, só precisa do Node)
#   bash tests/validar.sh            o mesmo e os testes de tela, com o servidor de testes na porta 8099 e a base fictícia
# Sai com erro se qualquer etapa falhar.
cd "$(dirname "$0")/.." || exit 1
falhas=0
etapa() { local nome=$1; shift; local saida; if saida=$("$@" 2>&1); then echo "ok     $nome · $(tail -1 <<<"$saida" | cut -c1-110)"; else echo "FALHA  $nome"; grep -iE "falh|erro|error|NÃO PUBLICAR|^- " <<<"$saida" | head -8; falhas=$((falhas + 1)); fi; }

for f in js/*.js boot.js sw.js offline.js; do node --check "$f" || falhas=$((falhas + 1)); done; echo "       sintaxe conferida"
etapa "travas de publicação" node tests/guarda.mjs "${BASE:-origin/main}"
etapa "cálculos de produtividade" node tests/produtividade.test.js
etapa "cálculos do ponto" node tests/ponto/motor.test.js
etapa "cálculos do planejamento" node tests/estrategia.test.js
etapa "regras do aviso no celular" node --experimental-strip-types tests/push/regras.test.mjs

if [ "$1" != "--rapido" ]; then
  if ! curl -sf -o /dev/null http://127.0.0.1:8099/; then echo "FALHA  servidor de testes desligado (tests/ponto/LEIA-ME.md)"; exit 1; fi
  for t in nomenclatura central notif_lidas notif_conferencia modulos planejamento concorrencia estresse memoria; do etapa "tela: $t" python3 "tests/sistema/$t.py"; done
fi
[ $falhas -eq 0 ] && echo "VALIDADO" || { echo "NÃO PUBLICAR: $falhas etapa(s) com falha"; exit 1; }
