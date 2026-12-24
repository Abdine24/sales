#!/bin/sh
# Sauvegarde de TOUTES les bases Postgres d'iVente : control_plane + la base de chaque boutique
# (tenant_<slug>, et `vente` pour la toute première boutique). Un passage = un dossier horodaté
# dans $BACKUP_DIR, un fichier pg_dump au format custom compressé (-Fc) par base.
#
# Lancé une fois par jour par scheduler.sh (service `backup` de deploy/docker-compose.yml),
# ou à la main :  docker compose exec backup sh /app/backup/pg-backup.sh
# Restauration : pg-restore.sh, voir server/deploy/README-backups.md.
#
# Connexion : variables libpq standard (PGHOST, PGPORT, PGUSER, PGPASSWORD) — aucun secret ici.
#
# Variables :
#   BACKUP_DIR                    dossier des sauvegardes (défaut /backups)
#   BACKUP_RETENTION_DAYS         nombre de jours de sauvegardes locales gardés (défaut 14)
#   BACKUP_REMOTE                 optionnel — destination rclone (ex. "offsite:mon-bucket/ivente").
#                                 Vide = copie locale uniquement.
#   BACKUP_REMOTE_RETENTION_DAYS  optionnel — si défini, supprime côté distant les fichiers plus
#                                 vieux que N jours. Vide = rien n'est jamais supprimé à distance.
#
# Code de sortie : 0 si toutes les bases ont été sauvegardées (et copiées à distance si
# BACKUP_REMOTE est défini), 1 sinon. Une base en échec n'empêche pas les autres d'être
# sauvegardées : le dossier est alors suffixé .ECHEC et aucune bonne sauvegarde n'est supprimée.

set -u
# Les dumps contiennent des données personnelles : lisibles par root seulement.
umask 077

BACKUP_DIR="${BACKUP_DIR:-/backups}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
BACKUP_REMOTE="${BACKUP_REMOTE:-}"
BACKUP_REMOTE_RETENTION_DAYS="${BACKUP_REMOTE_RETENTION_DAYS:-}"
CONTROL_DB="control_plane"

log() { echo "[backup $(date -u +%Y-%m-%dT%H:%M:%SZ)] $*"; }
err() { echo "[backup $(date -u +%Y-%m-%dT%H:%M:%SZ)] ERREUR: $*" >&2; }

is_uint() { case "$1" in ''|*[!0-9]*) return 1 ;; *) return 0 ;; esac; }

if ! is_uint "$BACKUP_RETENTION_DAYS" || [ "$BACKUP_RETENTION_DAYS" -lt 1 ]; then
  err "BACKUP_RETENTION_DAYS doit être un entier >= 1 (reçu: '$BACKUP_RETENTION_DAYS')."
  exit 1
fi
if [ -n "$BACKUP_REMOTE_RETENTION_DAYS" ] && { ! is_uint "$BACKUP_REMOTE_RETENTION_DAYS" || [ "$BACKUP_REMOTE_RETENTION_DAYS" -lt 1 ]; }; then
  err "BACKUP_REMOTE_RETENTION_DAYS doit être vide ou un entier >= 1 (reçu: '$BACKUP_REMOTE_RETENTION_DAYS')."
  exit 1
fi

mkdir -p "$BACKUP_DIR" || { err "impossible de créer $BACKUP_DIR"; exit 1; }

# --- Verrou : jamais deux sauvegardes en même temps (planifiée + manuelle) ---------------
# flock : le noyau libère le verrou à la fin du processus, même tué net. Un numéro de processus
# noté dans le volume serait trompeur : après un redémarrage du conteneur, il peut désigner un
# tout autre processus et bloquer la sauvegarde.
exec 9>"$BACKUP_DIR/.lock" || { err "impossible d'ouvrir le verrou $BACKUP_DIR/.lock"; exit 1; }
if ! flock -n 9; then
  err "une sauvegarde est déjà en cours — abandon."
  exit 1
fi
trap 'exit 1' INT TERM

# Un passage interrompu (conteneur arrêté en plein dump) laisse un dossier .en-cours :
# il est incomplet, on le marque comme tel plutôt que de le laisser passer pour bon.
for stale in "$BACKUP_DIR"/*.en-cours; do
  [ -d "$stale" ] || continue
  log "passage interrompu détecté : $(basename "$stale") -> .ECHEC"
  mv "$stale" "${stale%.en-cours}.ECHEC"
done

# Après un redémarrage du VPS, ce conteneur peut démarrer avant Postgres : on l'attend 1 min.
tries=0
until pg_isready -q || [ "$tries" -ge 30 ]; do tries=$((tries + 1)); sleep 2; done

STAMP="$(date -u +%Y-%m-%d_%H%M%S)"
WORK="$BACKUP_DIR/$STAMP.en-cours"
mkdir "$WORK" || { err "impossible de créer $WORK"; exit 1; }
log "début — dossier $STAMP"

failures=0
fail() { err "  $*"; failures=$((failures + 1)); }

# dump_db <base> : pg_dump -Fc vers un fichier temporaire, relu EN ENTIER par pg_restore avant
# d'être renommé en <base>.dump (`pg_restore --list` ne lirait que le sommaire, pas les données).
dump_db() {
  db="$1"
  out="$WORK/$db.dump"
  if pg_dump -Fc --dbname="$db" --file="$out.part" 2>"$out.err" \
     && pg_restore --file=/dev/null "$out.part" 2>>"$out.err"; then
    mv "$out.part" "$out"
    rm -f "$out.err"
    log "  ok  $db ($(wc -c < "$out" | tr -d ' ') octets)"
  else
    rm -f "$out.part"
    fail "pg_dump a échoué pour $db : $(tr '\n' ' ' < "$out.err")"
  fi
}

# --- Liste des bases ---------------------------------------------------------------------
# Toutes celles du serveur, et non celles de l'annuaire control_plane.boutiques : si l'annuaire
# est abîmé, les boutiques sont sauvegardées quand même. (tr : psql sous Windows, utilisé pour
# les tests locaux, écrit des fins de ligne CRLF.)
LIST="$WORK/.bases"
if ! psql --dbname=postgres -X -A -t -v ON_ERROR_STOP=1 -c "
  select datname from pg_database
   where not datistemplate and datname <> 'postgres' order by datname" > "$LIST.raw" 2>"$LIST.err"; then
  fail "impossible de lister les bases : $(tr '\n' ' ' < "$LIST.err")"
fi
tr -d '\r' < "$LIST.raw" > "$LIST"

bases=0
while read -r db; do
  case "$db" in
    '') continue ;;
    -*|*[!A-Za-z0-9_-]*) fail "nom de base inattendu, non sauvegardée : '$db'"; continue ;;
  esac
  dump_db "$db" < /dev/null
  bases=$((bases + 1))
done < "$LIST"

# --- Contrôle avec l'annuaire --------------------------------------------------------------
# Une boutique 'active'/'suspended' sans base est une anomalie ('failed'/'provisioning' peuvent
# ne pas en avoir). Un annuaire vide aussi : c'est ce que donnerait un volume Postgres perdu puis
# recréé à vide par l'API, et la rotation ne doit surtout pas effacer les vraies sauvegardes.
if psql --dbname="$CONTROL_DB" -X -A -t -v ON_ERROR_STOP=1 -c "
  select coalesce(d.datname, '!' || b.db_name)
    from boutiques b left join pg_database d on d.datname = b.db_name
   where b.status in ('active', 'suspended')" > "$LIST.raw" 2>"$LIST.err"; then
  tr -d '\r' < "$LIST.raw" > "$LIST"
  [ -s "$LIST" ] || fail "aucune boutique dans $CONTROL_DB : base vide ou recréée ?"
  while read -r db; do
    case "$db" in '!'*) fail "la boutique ${db#!} n'a pas de base Postgres" ;; esac
  done < "$LIST"
else
  fail "impossible de lire l'annuaire $CONTROL_DB : $(tr '\n' ' ' < "$LIST.err")"
fi
rm -f "$LIST" "$LIST.raw" "$LIST.err"

# Rôles (sans les mots de passe : le rôle `vente` est recréé par l'image postgres à partir
# de POSTGRES_PASSWORD). Utile seulement pour une reconstruction complète du serveur.
if pg_dumpall --globals-only --no-role-passwords --file="$WORK/globals.sql" 2>"$WORK/globals.err"; then
  rm -f "$WORK/globals.err"
  log "  ok  rôles (globals.sql)"
else
  fail "pg_dumpall --globals-only a échoué : $(tr '\n' ' ' < "$WORK/globals.err")"
fi

# Sommes de contrôle, vérifiées par pg-restore.sh avant toute restauration.
( cd "$WORK" && sha256sum ./*.dump ./*.sql > SHA256SUMS ) || fail "sommes de contrôle incomplètes"

FINAL="$BACKUP_DIR/$STAMP"
[ "$failures" -eq 0 ] || FINAL="$FINAL.ECHEC"
mv "$WORK" "$FINAL" || { err "impossible de renommer $WORK"; exit 1; }
log "fin — $bases base(s), $failures échec(s) -> $(basename "$FINAL")"

# --- Rotation locale ---------------------------------------------------------------------
# Garde les dossiers des BACKUP_RETENTION_DAYS derniers jours (aujourd'hui compris), d'après la
# date du nom. Après un passage en échec, seuls les vieux .ECHEC partent : jamais une bonne
# sauvegarde, mais une panne qui dure ne remplit pas non plus le disque (celui de Postgres).
dumps_ok=0
if [ "$failures" -eq 0 ]; then
  dumps_ok=1
  date -u +%Y-%m-%dT%H:%M:%SZ > "$BACKUP_DIR/last_success"
fi
now_s="$(date -u +%s)"
cutoff="$(date -u -d "@$((now_s - (BACKUP_RETENTION_DAYS - 1) * 86400))" +%Y%m%d)"
for d in "$BACKUP_DIR"/20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]_*; do
  [ -d "$d" ] || continue
  [ "$d" != "$FINAL" ] || continue
  case "$d" in *.ECHEC) ;; *) [ "$dumps_ok" -eq 1 ] || continue ;; esac
  day="$(basename "$d" | cut -c1-10 | tr -d '-')"
  is_uint "$day" || continue
  if [ "$day" -lt "$cutoff" ]; then
    log "rotation : suppression de $(basename "$d")"
    rm -rf "$d"
  fi
done

# --- Copie hors du VPS (optionnelle) ------------------------------------------------------
if [ -n "$BACKUP_REMOTE" ]; then
  log "copie vers $BACKUP_REMOTE"
  # copy (pas sync) : n'efface jamais rien à distance ; rattrape aussi les jours où la
  # copie aurait échoué, puisque les fichiers déjà présents sont ignorés.
  if rclone copy "$BACKUP_DIR" "$BACKUP_REMOTE" \
       --exclude "/.lock" --exclude "/*.en-cours/**" --exclude "/last_success" \
       --exclude "/rapatrie/**" --stats-one-line --stats 0 2>&1; then
    log "copie distante ok"
    # Même règle qu'en local : rien n'est supprimé à distance tant que les sauvegardes échouent.
    if [ -n "$BACKUP_REMOTE_RETENTION_DAYS" ] && [ "$dumps_ok" -eq 1 ]; then
      log "rotation distante : fichiers de plus de ${BACKUP_REMOTE_RETENTION_DAYS} jours"
      { rclone delete "$BACKUP_REMOTE" --min-age "${BACKUP_REMOTE_RETENTION_DAYS}d" 2>&1 \
        && rclone rmdirs "$BACKUP_REMOTE" --leave-root 2>&1; } \
        || err "rotation distante en échec (les copies restent en place)"
    fi
  else
    fail "copie distante en échec — la sauvegarde locale reste disponible."
  fi
fi

[ "$failures" -eq 0 ]
