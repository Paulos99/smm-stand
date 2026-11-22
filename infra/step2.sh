#!/usr/bin/env bash
set -euo pipefail
source <(sed 's/ /\n/g' ids.txt)
y(){ timeout 200 yc --profile smm --folder-id b1gibd821or94p6f9v1q "$@"; }
set -a; . /workspace/secure/smm-stand.env; set +a
PAYLOAD=$(python3 -c 'import json,os;print(json.dumps([{"key":"AWS_ACCESS_KEY_ID","text_value":os.environ["AWS_ACCESS_KEY_ID"]},{"key":"AWS_SECRET_ACCESS_KEY","text_value":os.environ["AWS_SECRET_ACCESS_KEY"]},{"key":"STAND_ACCOUNTS","text_value":open("/workspace/secure/smm-stand-accounts.json").read()}]))')
LB=$(y lockbox secret get smm-stand-secrets --format json 2>/dev/null | python3 -c 'import sys,json;print(json.load(sys.stdin)["id"])' 2>/dev/null || true)
if [ -n "$LB" ]; then y lockbox secret add-version --id $LB --payload "$PAYLOAD" >/dev/null; else LB=$(y lockbox secret create --name smm-stand-secrets --description "SMM stand (test only)" --payload "$PAYLOAD" --format json | python3 -c 'import sys,json;print(json.load(sys.stdin)["id"])'); fi
y lockbox secret add-access-binding --id $LB --role lockbox.payloadViewer --subject serviceAccount:$SA >/dev/null || echo warn-lb-role
VER=$(y lockbox secret get --id $LB --format json | python3 -c 'import sys,json;print(json.load(sys.stdin)["current_version"]["id"])')
echo "LB=$LB VER=$VER" > lb.txt; cat lb.txt
