set -eu
mkdir -p /run/dbus
dbus-uuidgen --ensure
dbus-daemon --system
warp-svc >/dev/null 2>&1 &
sleep 4
warp-cli --accept-tos mode proxy
warp-cli --accept-tos proxy port 40000
warp-cli --accept-tos connect
setpriv --reuid=nobody --regid=nogroup --clear-groups --no-new-privs python3 -I /relay.py &
wait -n
exit 1
