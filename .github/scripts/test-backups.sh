#!/bin/sh
# Test de bout en bout des sauvegardes (server/backup/) contre un vrai serveur Postgres JETABLE :
# il crée puis SUPPRIME des bases. Connexion par PGHOST, PGPORT, PGUSER, PGPASSWORD.
#   sh test-backups.sh <partie> <dossier des scripts> <dossier des fichiers .sql de l'API>
# Parties : sauvegarde, restauration, pannes, dumps, planificateur, essais, distant. Elles peuvent tourner en même temps, à
# condition d'avoir chacune son serveur Postgres.
# Lancé par .github/workflows/test-backups.yml dans l'image de l'API (Alpine, client Postgres 16).

set -u
PART="$1"; S="$2"; SQL="$3"
T="$(mktemp -d)"
export BACKUP_DIR="$T/backups" BACKUP_TICK_SECONDS=1 BACKUP_RETRY_SECONDS=2
SHOPS="vente tenant_ma-boutique"
bad=0

check() { # check <libellé> <commande...>
  label="$1"; shift
  if "$@" >/dev/null 2>&1; then echo "ok    $label"; else echo "ÉCHEC $label"; bad=$((bad + 1)); fi
}
not() { ! "$@"; }
q() { psql -X -A -t -q -v ON_ERROR_STOP=1 --dbname="$1" -c "$2" | tr -d '\r'; }
# Empreinte de tout le contenu d'une base (structure, données, séquences).
hash() { pg_dump --dbname="$1" | tr -d '\r' | grep -v -E '^\\(un)?restrict ' | sort | sha256sum; }
hashes() { for b in control_plane $SHOPS; do echo "$b $(hash "$b")"; done; }
backup() { sh "$S/pg-backup.sh" > "$T/log" 2>&1; }
last() { ls -d "$BACKUP_DIR"/20* | tail -1; }
count() { ls -d "$BACKUP_DIR"/20* 2>/dev/null | wc -l | tr -d ' '; }

if [ -n "$(q postgres "select 1 from pg_database where datname = 'control_plane'")" ]; then
  echo "control_plane existe déjà : ce serveur n'est pas jetable, arrêt." >&2; exit 1
fi

echo "--- Jeu de données : 2 boutiques (dont la base historique vente), 1 création échouée"
[ -n "$(q postgres "select 1 from pg_database where datname = 'vente'")" ] || q postgres 'create database vente'
q postgres 'create database control_plane'
psql -X -q -v ON_ERROR_STOP=1 -d control_plane -f "$SQL/controlPlaneSchema.sql" >/dev/null 2>&1
q control_plane "insert into boutiques (slug, nom, db_name, status) values
  ('sales', 'Premiere', 'vente', 'active'),
  ('ma-boutique', chr(201) || 't' || chr(233), 'tenant_ma-boutique', 'suspended'), ('ratee', 'Ratee', 'tenant_ratee', 'failed')"
for b in $SHOPS; do
  [ "$b" = vente ] || q postgres "create database \"$b\""
  psql -X -q -v ON_ERROR_STOP=1 -d "$b" -f "$SQL/schema.sql" >/dev/null 2>&1
  q "$b" "create table test_donnees (id serial primary key, txt text);
          insert into test_donnees (txt) select chr(233) || chr(8364) || ' $b ' || md5(i::text) from generate_series(1, 2000) i"
done
REF="$(hashes)"
check "données de test en place" [ "$(q vente 'select count(*) from test_donnees')" = 2000 ]

ratee() { q control_plane "update boutiques set status = '$1' where slug = 'ratee'"; } # active = panne

# run_sched <nombre de sauvegardes attendu> : lance scheduler.sh, attend ce nombre (60 s au plus),
# laisse 5 s de plus pour voir s'il en fait trop, puis l'arrête.
run_sched() {
  sh "$S/scheduler.sh" > "$T/sched" 2>&1 & p=$!
  i=0; until [ "$(count)" -ge "$1" ] || [ "$i" -ge 60 ]; do i=$((i + 1)); sleep 1; done
  sleep 5; kill -TERM "$p"; wait "$p"
}

part_sauvegarde() {
echo "--- Sauvegarde"
check "sauvegarde réussie" backup
GOOD="$(last)"
for b in control_plane $SHOPS; do check "$b.dump présent" [ -s "$GOOD/$b.dump" ]; done
check "boutique « failed » ignorée" not test -e "$GOOD/tenant_ratee.dump"
check "sommes de contrôle justes" sh -c "cd '$GOOD' && sha256sum -c SHA256SUMS"
check "date de réussite écrite" test -s "$BACKUP_DIR/last_success"

echo "--- Verrou"
( exec 9>"$BACKUP_DIR/.lock"; flock -n 9; exec sleep 60 ) & holder=$!
sleep 1
check "2e sauvegarde simultanée refusée" not backup
check "  avec le bon message" grep -q "déjà en cours" "$T/log"
kill -9 "$holder"; wait "$holder" 2>/dev/null
check "verrou libéré après un arrêt brutal" backup
}

part_restauration() {
check "sauvegarde réussie" backup
GOOD="$(last)"
echo "--- Restaurer une boutique (§ 4) après une suppression"
q tenant_ma-boutique 'delete from test_donnees where id > 10'
q postgres 'create database "tenant_ma-boutique_restore"'
pg_restore --dbname=tenant_ma-boutique_restore --no-owner --exit-on-error "$GOOD/tenant_ma-boutique.dump"
psql -X -q -d postgres -v ON_ERROR_STOP=1 -c 'alter database "tenant_ma-boutique" rename to "tenant_ma-boutique_old_1"' \
  -c 'alter database "tenant_ma-boutique_restore" rename to "tenant_ma-boutique"'
check "toutes les bases identiques à l'origine" [ "$(hashes)" = "$REF" ]
check "ancienne base gardée" [ "$(q tenant_ma-boutique_old_1 'select count(*) from test_donnees')" = 10 ]
q postgres 'drop database "tenant_ma-boutique_old_1"'

echo "--- Tout reconstruire (§ 5)"
check "refus si les bases contiennent des données" not sh "$S/pg-restore.sh" "$GOOD"
check "  et rien n'a changé" [ "$(hashes)" = "$REF" ]
for b in control_plane $SHOPS; do q postgres "drop database \"$b\""; done
q postgres 'create database vente' # serveur neuf : l'image postgres crée une base vente vide
cp -r "$GOOD" "$T/abime"; echo x >> "$T/abime/vente.dump"
check "refus d'un dump abîmé" not sh "$S/pg-restore.sh" "$T/abime"
check "reconstruction complète" sh "$S/pg-restore.sh" "$GOOD"
check "toutes les bases identiques à l'origine" [ "$(hashes)" = "$REF" ]
}

part_pannes() {
echo "--- Échecs et rotation"
check "sauvegarde réussie" backup
GOOD="$(last)"
mkdir "$BACKUP_DIR/2020-01-01_023000" "$BACKUP_DIR/2020-01-02_023000.ECHEC" "$BACKUP_DIR/2020-01-03_023000.en-cours"
cp "$GOOD/vente.dump" "$BACKUP_DIR/2020-01-01_023000/"
ratee active
check "boutique active sans base = échec" not backup
check "  dossier marqué .ECHEC, autres bases sauvées" [ -s "$(last)/vente.dump" ]
check "  vieille bonne sauvegarde gardée" [ -d "$BACKUP_DIR/2020-01-01_023000" ]
check "  vieux .ECHEC supprimés" not test -d "$BACKUP_DIR/2020-01-02_023000.ECHEC"
check "  passage interrompu marqué puis supprimé" not test -d "$BACKUP_DIR/2020-01-03_023000.en-cours"
ratee failed
}

part_dumps() {
echo "--- Dump tronqué, annuaire vide"
mkdir "$BACKUP_DIR" "$BACKUP_DIR/2020-01-01_023000"
mkdir "$T/bin"; real="$(command -v pg_dump)"
cat > "$T/bin/pg_dump" <<X
#!/bin/sh
"$real" "\$@" || exit 1
for a in "\$@"; do case "\$a" in --file=*vente.dump.part) f="\${a#--file=}"
  n=\$(wc -c < "\$f"); head -c \$((n * 9 / 10)) "\$f" > "\$f.x" && mv "\$f.x" "\$f" ;; esac; done
X
chmod +x "$T/bin/pg_dump"
check "dump tronqué détecté" not env PATH="$T/bin:$PATH" sh "$S/pg-backup.sh"
check "  sur la bonne base seulement" [ ! -e "$(last)/vente.dump" -a -s "$(last)/tenant_ma-boutique.dump" ]

q control_plane "alter table boutiques rename to boutiques_x; create table boutiques as select * from boutiques_x limit 0"
check "annuaire vide = échec" not backup
q control_plane "drop table boutiques; alter table boutiques_x rename to boutiques"
sleep 1
check "retour à la normale" backup
check "  vieille sauvegarde enfin supprimée" not test -d "$BACKUP_DIR/2020-01-01_023000"
}

part_planificateur() {
echo "--- Planificateur"
export BACKUP_TIME; BACKUP_TIME="$(date -u -d "@$(($(date -u +%s) - 120))" +%H:%M)"
rm -rf "$BACKUP_DIR"; mkdir "$BACKUP_DIR"
check "arrêt propre" run_sched 1
check "1re sauvegarde faite dès le démarrage" [ "$(count)" = 1 ]
run_sched 1
check "pas de 2e sauvegarde après redémarrage" [ "$(count)" = 1 ]
touch -d "2020-01-01 00:00" "$BACKUP_DIR/last_success"
run_sched 2
check "sauvegarde manquée rattrapée" [ "$(count)" = 2 ]
check "heure invalide refusée" not env BACKUP_TIME=25:00 sh "$S/scheduler.sh"
}

part_essais() {
echo "--- Planificateur, sauvegarde toujours en échec"
export BACKUP_TIME; BACKUP_TIME="$(date -u -d "@$(($(date -u +%s) - 120))" +%H:%M)"
ratee active
run_sched 3
check "3 essais, pas plus, en cas d'échec" [ "$(count)" = 3 ]
ratee failed
}

part_distant() {
echo "--- Copie distante"
if command -v rclone >/dev/null; then
  R="$T/distant"; mkdir -p "$R/2020-01-01_023000"; echo x > "$R/2020-01-01_023000/vente.dump"
  touch -d "2020-01-01 00:00" "$R/2020-01-01_023000/vente.dump"
  export RCLONE_CONFIG_OFFSITE_TYPE=local BACKUP_REMOTE="offsite:$R" BACKUP_REMOTE_RETENTION_DAYS=30
  ratee active
  backup
  check "échec : la vieille copie distante reste" [ -e "$R/2020-01-01_023000/vente.dump" ]
  ratee failed
  sleep 1
  check "copie distante réussie" backup
  check "  fichiers identiques" sh -c "cd '$R/$(basename "$(last)")' && sha256sum -c SHA256SUMS"
  check "  vieille copie supprimée après une réussite" not test -e "$R/2020-01-01_023000"
  check "  fichiers de service non copiés" not test -e "$R/last_success" -o -e "$R/.lock"
  sleep 1
  check "destination invalide = échec signalé" not env BACKUP_REMOTE=inconnu:x sh "$S/pg-backup.sh"
else
  echo "--    rclone absent, non testé ici"
fi
}

"part_$PART"
for b in control_plane $SHOPS; do q postgres "drop database \"$b\""; done
rm -rf "$T"
echo
if [ "$bad" -eq 0 ]; then echo "$PART : tout est bon."; else echo "$PART : $bad contrôle(s) en échec."; exit 1; fi
