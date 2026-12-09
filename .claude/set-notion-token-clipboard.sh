#!/bin/zsh
# Prende il token Notion dagli appunti (copiato prima con Cmd+C) e lo salva
# in .claude/notion.env senza mostrarlo a schermo.
T="$(pbpaste | tr -d '[:space:]')"
if [[ "$T" != ntn_* && "$T" != secret_* ]]; then
  echo 'Negli appunti non c’è un token Notion (deve iniziare con ntn_ o secret_). Copialo e riprova.'
  exit 1
fi
umask 077
printf 'NOTION_TOKEN=%s\n' "$T" > /Users/floradamiano/Downloads/Claude-code-apps/pipas-fest/.claude/notion.env
unset T
echo 'Fatto: token salvato.'
