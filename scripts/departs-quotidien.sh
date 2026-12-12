#!/bin/sh
# Départs d'entreprises : envoie les avis dus (dont l'avertissement quinze
# jours avant) et reprend le retrait des fichiers en attente. Ne supprime
# jamais une entreprise : cela demande la confirmation du propriétaire.
# Efface aussi les connexions et demandes dont la durée annoncée est passée.
#
# Même appel local et même secret que facturation-mensuelle.sh. Rejouable.
set -eu

DOSSIER_APP="${DOSSIER_APP:-/app/securionis}"
secret=$(sed -n 's/^FACTURATION_CRON_SECRET=//p' "$DOSSIER_APP/.env" | tail -n 1)
[ -n "$secret" ] || { echo "FACTURATION_CRON_SECRET absent : aucun avis de départ ne partira." >&2; exit 1; }

umask 077
entetes=$(mktemp)
trap 'rm -f "$entetes"' EXIT
printf 'Authorization: Bearer %s\n' "$secret" > "$entetes"
unset secret
curl -sS --fail-with-body --max-time 330 -X POST -H @"$entetes" "http://127.0.0.1:3000/api/plateforme/tache-departs"
echo
