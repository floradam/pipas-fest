#!/bin/zsh
# Salva il token Notion in .claude/notion.env senza mostrarlo a schermo.
printf 'Incolla il token Notion (non si vedrà mentre incolli) e premi Invio: '
read -rs T
echo
if [[ -z "$T" ]]; then echo 'Nessun token inserito, riprova.'; exit 1; fi
umask 077
printf 'NOTION_TOKEN=%s\n' "$T" > /Users/floradamiano/Downloads/Claude-code-apps/pipas-fest/.claude/notion.env
unset T
echo 'Fatto: token salvato. Torna nella chat.'
