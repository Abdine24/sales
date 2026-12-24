#!/bin/sh
# Recrée des bases à partir d'un dossier de sauvegarde de pg-backup.sh :
#   sh pg-restore.sh <dossier>             toutes les bases du dossier (serveur perdu, § 5)
#   sh pg-restore.sh <dossier> <base>...   seulement celles-ci
#
# N'écrase JAMAIS de données : si une des bases existe déjà et contient des tables, rien n'est
# fait. Une base existante mais vide est remplacée (l'image postgres crée d'office une base
# `vente` vide, qui est aussi le nom de la base de la première boutique).
# Pour revenir en arrière sur une boutique encore en service : § 4 de README-backups.md.

set -u

err() { echo "[restore] ERREUR: $*" >&2; }
# tr : psql sous Windows (tests locaux) écrit des fins de ligne CRLF.
query() { psql -X -A -t -v ON_ERROR_STOP=1 --dbname="$1" -c "$2" | tr -d '\r'; }

DIR="${1:-}"
if [ -z "$DIR" ] || [ ! -f "$DIR/SHA256SUMS" ]; then
  err "usage : pg-restore.sh <dossier de sauvegarde> [base...] (dossier reçu : '$DIR')"
  exit 1
fi
shift
if [ "$#" -eq 0 ]; then
  for f in "$DIR"/*.dump; do set -- "$@" "$(basename "$f" .dump)"; done
fi

echo "[restore] vérification des fichiers de $DIR"
( cd "$DIR" && sha256sum -c SHA256SUMS ) || { err "fichier abîmé ou manquant, rien n'a été fait."; exit 1; }
pg_isready -q || { err "Postgres ne répond pas."; exit 1; }

# 1er tour : contrôles seulement. Rien n'est modifié tant qu'une seule base pose problème.
blocked=0
for db in "$@"; do
  [ -f "$DIR/$db.dump" ] || { err "$db.dump est absent du dossier."; blocked=1; continue; }
  exists="$(query postgres "select count(*) from pg_database where datname = '$db'")"
  [ "$exists" != 0 ] || continue
  tables="$(query "$db" "select count(*) from pg_stat_user_tables")"
  [ "$tables" = 0 ] || { err "la base $db existe déjà et contient des tables (${tables:-illisible})."; blocked=1; }
done
[ "$blocked" -eq 0 ] || { err "rien n'a été modifié."; exit 1; }

# 2e tour : restauration. Chaque base est restaurée dans une transaction : complète ou vide.
failed=""
for db in "$@"; do
  if psql -X -q -v ON_ERROR_STOP=1 --dbname=postgres \
       -c "drop database if exists \"$db\"" -c "create database \"$db\"" \
     && pg_restore --dbname="$db" --no-owner --single-transaction --exit-on-error "$DIR/$db.dump"; then
    echo "[restore]   ok  $db"
  else
    err "  $db n'a pas été restaurée."
    failed="$failed $db"
  fi
done

if [ -n "$failed" ]; then
  err "à relancer après correction : pg-restore.sh $DIR$failed"
  exit 1
fi
echo "[restore] terminé — $# base(s) restaurée(s)."
