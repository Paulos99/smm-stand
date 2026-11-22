#!/usr/bin/env bash
set -euo pipefail
F=b1gibd821or94p6f9v1q
y(){ timeout 300 yc --profile smm --folder-id $F "$@"; }
j(){ python3 -c 'import sys,json;print(json.load(sys.stdin)["id"])'; }
SA=$(y iam service-account get smm-stand-runtime --format json 2>/dev/null | j || true)
[ -n "$SA" ] || SA=$(y iam service-account create --name smm-stand-runtime --description "SMM stand runtime (test only)" --format json | j)
echo "SA=$SA"
y resource-manager folder add-access-binding $F --role ai.languageModels.user --subject serviceAccount:$SA >/dev/null 2>&1 || echo "warn ai role"
DB=$(y ydb database get smm-stand-db --format json 2>/dev/null | j || true)
[ -n "$DB" ] || DB=$(y ydb database create --name smm-stand-db --serverless --sls-storage-size 1GB --sls-throttling-rcu 0 --format json | j)
echo "DB=$DB"
REG=$(y container registry get smm-stand --format json 2>/dev/null | j || true)
[ -n "$REG" ] || REG=$(y container registry create --name smm-stand --format json | j)
echo "REG=$REG"
y container registry add-access-binding --id $REG --role container-registry.images.puller --subject serviceAccount:$SA >/dev/null 2>&1 || echo "warn reg role"
CT=$(y serverless container get smm-stand --format json 2>/dev/null | j || true)
[ -n "$CT" ] || CT=$(y serverless container create --name smm-stand --description "SMM stand API (test only)" --format json | j)
echo "CT=$CT"
y serverless container add-access-binding --id $CT --role serverless.containers.invoker --subject serviceAccount:$SA >/dev/null 2>&1 || echo "warn invoker"
# static key -> 600 file, never printed
umask 077; ENVF=/workspace/secure/smm-stand.env
if [ ! -s $ENVF ]; then
  y iam access-key create --service-account-id $SA --description smm-stand-docapi --format json | python3 -c '
import sys,json;d=json.load(sys.stdin);print("AWS_ACCESS_KEY_ID="+d["access_key"]["key_id"]);print("AWS_SECRET_ACCESS_KEY="+d["secret"])' > $ENVF
  chmod 600 $ENVF; echo "key saved"
fi
echo "SA=$SA DB=$DB REG=$REG CT=$CT" > ids.txt
