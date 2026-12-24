#!/bin/sh
# Point d'entrée du service `backup` (deploy/docker-compose.yml) : lance pg-backup.sh une fois
# par jour à BACKUP_TIME (HH:MM, heure UTC — l'image n'embarque pas de fuseaux horaires).
#
# Règle : si la dernière sauvegarde réussie (date de $BACKUP_DIR/last_success) est antérieure à la
# dernière échéance, il faut sauvegarder. Un VPS éteint à l'heure dite rattrape donc au démarrage,
# et la première sauvegarde se fait dès l'installation. En cas d'échec : 3 essais au plus par
# échéance, espacés d'une heure.
#
# Une simple boucle plutôt que crond : crond ne transmet pas les variables d'environnement du
# conteneur (PGPASSWORD, BACKUP_REMOTE, RCLONE_CONFIG_*...) aux tâches qu'il lance.

set -u

BACKUP_DIR="${BACKUP_DIR:-/backups}"
BACKUP_TIME="${BACKUP_TIME:-02:30}"
MAX_TRIES=3
# Modifiés seulement par les tests, pour ne pas attendre des heures.
RETRY_SECONDS="${BACKUP_RETRY_SECONDS:-3600}"
TICK_SECONDS="${BACKUP_TICK_SECONDS:-20}"
SCRIPT="$(dirname "$0")/pg-backup.sh"

case "$BACKUP_TIME" in
  [01][0-9]:[0-5][0-9]|2[0-3]:[0-5][0-9]) ;;
  *) echo "[backup] ERREUR: BACKUP_TIME doit être au format HH:MM (reçu: '$BACKUP_TIME')." >&2; exit 1 ;;
esac
# Le zéro initial est retiré : « 08 » serait lu comme un nombre octal invalide.
h="${BACKUP_TIME%:*}"; m="${BACKUP_TIME#*:}"
offset=$(( ${h#0} * 3600 + ${m#0} * 60 ))

# PID 1 d'un conteneur : sans trap, SIGTERM serait ignoré et `docker compose stop` attendrait la
# fin du délai de grâce. `sleep & wait` permet au trap de s'exécuter tout de suite.
trap 'echo "[backup] arrêt demandé."; exit 0' INT TERM

echo "[backup] planificateur démarré — sauvegarde quotidienne à $BACKUP_TIME UTC" \
     "(rétention locale ${BACKUP_RETENTION_DAYS:-14} j, copie distante: ${BACKUP_REMOTE:-désactivée})."

slot=0; tries=0; last_try=0
while :; do
  now="$(date -u +%s)"
  due=$((now - now % 86400 + offset))
  [ "$due" -le "$now" ] || due=$((due - 86400))
  [ "$due" -eq "$slot" ] || { slot="$due"; tries=0; last_try=0; }
  done_at="$(stat -c %Y "$BACKUP_DIR/last_success" 2>/dev/null || echo 0)"

  if [ "$done_at" -lt "$due" ] && [ "$tries" -lt "$MAX_TRIES" ] \
     && [ $((now - last_try)) -ge "$RETRY_SECONDS" ]; then
    tries=$((tries + 1)); last_try="$now"
    sh "$SCRIPT" || echo "[backup] ERREUR: sauvegarde en échec, essai $tries/$MAX_TRIES (voir ci-dessus)." >&2
  fi
  sleep "$TICK_SECONDS" &
  wait $!
done
