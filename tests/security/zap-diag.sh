#!/usr/bin/env bash
# Diagnostic du démarrage de ZAP. Usage : zap-diag.sh <image> <libellé> <std|headless> [options docker...]
# Variables : ZAP_EXTRA (options ZAP en plus), WAIT (secondes, 300 par défaut)
set -u
IMG="${1:?image}"; LABEL="${2:?libellé}"; MODE="${3:?std ou headless}"; shift 3
PORT=18090; WAIT="${WAIT:-300}"; NAME="zapdiag-$$"; HEX=$(printf '%04X' "$PORT")
case "$MODE" in
  std)      LAUNCH="/zap/zap-x.sh" ;;
  headless) LAUNCH="env JAVA_TOOL_OPTIONS=-Djava.awt.headless=true /zap/zap.sh" ;;
  *) echo "mode inconnu"; exit 2 ;;
esac
trap 'docker rm -f "$NAME" >/dev/null 2>&1' EXIT
echo "[$LABEL] image : $(docker image inspect --format '{{index .RepoDigests 0}}' "$IMG" 2>/dev/null)"
docker run -d --name "$NAME" --entrypoint sh "$@" "$IMG" -c \
  "$LAUNCH -daemon -port $PORT -host 0.0.0.0 -config api.disablekey=true -config 'api.addrs.addr.name=.*' -config api.addrs.addr.regex=true ${ZAP_EXTRA:-} >/tmp/zap.out 2>&1; sleep 3600" >/dev/null || exit 1
echo "[$LABEL] ressources : $(docker inspect --format 'CpuQuota={{.HostConfig.CpuQuota}} NanoCpus={{.HostConfig.NanoCpus}} Memory={{.HostConfig.Memory}}' "$NAME"), nproc=$(docker exec "$NAME" nproc)"
T0=$(date +%s); UP=0
while [ $(( $(date +%s) - T0 )) -lt "$WAIT" ]; do
  if docker exec -i "$NAME" python3 - >/dev/null 2>&1 <<PY
import urllib.request
urllib.request.urlopen("http://127.0.0.1:$PORT/JSON/core/view/version/", timeout=3).read()
PY
  then UP=1; break; fi
  sleep 5
done
EL=$(( $(date +%s) - T0 ))
[ "$UP" = 1 ] && echo "[$LABEL] RÉSULTAT : API joignable après ${EL}s" || echo "[$LABEL] RÉSULTAT : API NON joignable après ${EL}s"
docker exec -i "$NAME" python3 - <<PY
found = False
for f in ("/proc/net/tcp", "/proc/net/tcp6"):
    try:
        for line in open(f).read().splitlines()[1:]:
            p = line.split()
            if p[1].upper().endswith(":$HEX") and p[3] == "0A":
                found = True
    except OSError:
        pass
print("[$LABEL] socket en écoute sur le port :", "OUI" if found else "NON")
PY
docker exec "$NAME" sh -c 'grep -iE "listening|exception|error|severe" /tmp/zap.out | tail -6; echo "--- fin de sortie :"; tail -n 4 /tmp/zap.out' | cut -c1-200
if [ "$UP" != 1 ]; then
  docker exec -i "$NAME" python3 - <<'PY'
import os, signal
for p in os.listdir("/proc"):
    if not p.isdigit():
        continue
    try:
        c = open("/proc/%s/cmdline" % p, "rb").read()
    except OSError:
        continue
    if b"java" in c and b".jar" in c:
        os.kill(int(p), signal.SIGQUIT); print("SIGQUIT envoyé"); break
PY
  sleep 4
  docker cp "$NAME:/tmp/zap.out" "/tmp/$NAME.out" >/dev/null 2>&1
  echo "[$LABEL] pile du fil principal :"
  awk '/^"main"/{f=1} f{print} f&&/^$/{exit}' "/tmp/$NAME.out" | head -20 | cut -c1-160
  echo "[$LABEL] fils évoquant ZAP ou le réseau :"
  grep -E '^"' "/tmp/$NAME.out" | cut -d'"' -f2 | grep -iE 'zap|network|proxy|http|callback|addon|update' | head -15
  echo "[$LABEL] sortie complète : /tmp/$NAME.out"
fi
