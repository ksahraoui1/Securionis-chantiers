#!/bin/sh
# Génération mensuelle des brouillons de factures (le 1er à 06:00, Zurich).
#
# Appelle la route machine directement sur le conteneur (127.0.0.1:3000), sans
# passer par nginx ni Cloudflare : la route refuse toute requête qui porte
# leurs en-têtes. Le secret est lu dans le .env de l'application et passé par
# un fichier d'en-têtes temporaire, jamais sur la ligne de commande (visible
# dans la liste des processus). Rejouer le script est sans danger : la
# génération est idempotente par client et par mois.
set -eu

DOSSIER_APP="${DOSSIER_APP:-/app/securionis}"
URL="http://127.0.0.1:3000/api/facturation/tache-mensuelle"

secret=$(sed -n 's/^FACTURATION_CRON_SECRET=//p' "$DOSSIER_APP/.env" | tail -n 1)
if [ -z "$secret" ]; then
  echo "FACTURATION_CRON_SECRET absent de $DOSSIER_APP/.env : génération automatique inactive." >&2
  exit 1
fi

umask 077
entetes=$(mktemp)
trap 'rm -f "$entetes"' EXIT
printf 'Authorization: Bearer %s\nContent-Type: application/json\n' "$secret" > "$entetes"
unset secret

# Un mois précis peut être rattrapé : facturation-mensuelle.sh 2026-11
corps='{}'
if [ "${1:-}" != "" ]; then
  case "$1" in
    [0-9][0-9][0-9][0-9]-[0-9][0-9]) corps="{\"periode\":\"$1\"}" ;;
    *) echo "Mois attendu au format AAAA-MM." >&2; exit 2 ;;
  esac
fi

reponse=$(curl -sS --max-time 330 -o - -w '\n%{http_code}' -X POST -H @"$entetes" --data "$corps" "$URL")
code=$(printf '%s' "$reponse" | tail -n 1)
printf '%s\n' "$reponse" | sed '$d'
[ "$code" = "200" ] || { echo "Échec HTTP $code" >&2; exit 1; }
