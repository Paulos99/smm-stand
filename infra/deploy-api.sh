#!/usr/bin/env bash
# Build the stand API image (crane, no docker) and deploy a new container revision.
set -euo pipefail
cd "$(dirname "$0")"; source <(sed 's/ /\n/g' ids.txt); source <(sed 's/ /\n/g' lb.txt)
F=b1gibd821or94p6f9v1q; PUB=$(cat /workspace/secure/game-handoff/public.b64); y(){ timeout 400 yc --profile smm --folder-id $F "$@"; }
CRANE=/workspace/crane; TAG=cr.yandex/$REG/smm-stand:$(date +%Y%m%d%H%M%S)
rm -rf /tmp/stand-layer && mkdir -p /tmp/stand-layer/stand/content
cp ../server/server.mjs ../server/docapi.mjs ../server/game.mjs ../server/speech.mjs ../server/package.json /tmp/stand-layer/stand/
mkdir -p /tmp/stand-layer/stand/game-content && cp ../server/game-content/*.js ../server/game-content/lectures.json ../web/game/content/grade.js /tmp/stand-layer/stand/game-content/ && echo '{"type":"module"}' > /tmp/stand-layer/stand/game-content/package.json
cp ../web/js/formats/_game-parse.js /tmp/stand-layer/stand/game-parse.mjs
cp ../server/content/*.json /tmp/stand-layer/stand/content/
mkdir -p /tmp/stand-layer/stand/game-slides && cp -r ../server/game-slides/. /tmp/stand-layer/stand/game-slides/ # lesson slides (paid content, served only to signed-in players)
mkdir -p /tmp/stand-layer/stand/game-files && cp -r ../server/game-files/. /tmp/stand-layer/stand/game-files/ # lesson files (paid content, signed links for signed-in players only)
tar -C /tmp/stand-layer -cf /tmp/stand-layer.tar stand
$CRANE append -b node:22-slim -f /tmp/stand-layer.tar -t $TAG.base >/dev/null
$CRANE mutate $TAG.base --workdir /stand --entrypoint node --cmd server.mjs -t $TAG >/dev/null
echo "IMAGE=$TAG"
DOC=https://docapi.serverless.yandexcloud.net/ru-central1/b1gs8o85jdu369ukh23a/$DB
PREV=$(y serverless container revision list --container-id $CT --limit 1 --format json | python3 -c 'import sys,json;d=json.load(sys.stdin);print(d[0]["id"] if d else "none")')
echo "rollback=$PREV"
y serverless container revision deploy --container-id $CT --image $TAG --service-account-id $SA --memory 256MB --cores 1 --core-fraction 20 --concurrency 4 --execution-timeout 75s \
  --secret id=$LB,version-id=$VER,key=AWS_ACCESS_KEY_ID,environment-variable=AWS_ACCESS_KEY_ID \
  --secret id=$LB,version-id=$VER,key=AWS_SECRET_ACCESS_KEY,environment-variable=AWS_SECRET_ACCESS_KEY \
  --environment "YDB_DOCAPI_ENDPOINT=$DOC,YC_FOLDER_ID=$F,GPT_MODEL=aliceai-llm-flash/latest,GPT_FALLBACK=yandexgpt-lite/latest,AI_PER_USER_DAY=40,AI_GLOBAL_DAY=2000,ALLOWED_ORIGINS=https://paulos99.github.io;https://game.smmorbita.ru;http://127.0.0.1:9362,GAME_HANDOFF_PUB=$PUB" --format json | python3 -c 'import sys,json;d=json.load(sys.stdin);print("rev",d["id"],d["status"])'
y serverless container allow-unauthenticated-invoke --id $CT >/dev/null 2>&1 || true
y serverless container get --id $CT --format json | python3 -c 'import sys,json;print("URL",json.load(sys.stdin)["url"])'
