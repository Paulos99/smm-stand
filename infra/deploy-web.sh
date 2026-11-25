#!/usr/bin/env bash
# Static game on Yandex Cloud: bucket smm-game-web-b1gibd -> API Gateway smm-game-web-gw (game.smmorbita.ru, cert smm-game-cert); /api/* -> game container
set -euo pipefail; Y="yc --profile smm"; B=smm-game-web-b1gibd; W=/workspace/smm-stand/web
for t in "js:text/javascript; charset=utf-8" "mjs:text/javascript; charset=utf-8" "css:text/css; charset=utf-8" "html:text/html; charset=utf-8" "json:application/json" "webmanifest:application/manifest+json" "png:image/png" "webp:image/webp" "svg:image/svg+xml" "jpg:image/jpeg" "woff2:font/woff2" "woff:font/woff" "ttf:font/ttf" "mp3:audio/mpeg" "ico:image/x-icon"; do
  e=${t%%:*}; ct=${t#*:}; $Y storage s3 cp --recursive --only-show-errors --no-guess-mime-type --content-type "$ct" --cache-control "no-cache" --exclude "*" --include "*.$e" --exclude ".git/*" "$W/" "s3://$B/"; done
cat > /tmp/game-gw.yaml <<G
openapi: 3.0.0
info: { title: smm-game-web-gw, version: 1.0.0 }
paths:
  /:
    get:
      x-yc-apigateway-integration: { type: dummy, http_code: 302, http_headers: { Location: /game/ }, content: { text/plain: "" } }
  /game/:
    get:
      x-yc-apigateway-integration: { type: object_storage, bucket: $B, object: game/index.html, service_account_id: ajeni2tjfr80an8114ab }
  /api/{proxy+}:
    x-yc-apigateway-any-method:
      parameters: [{ name: proxy, in: path, required: true, schema: { type: string } }]
      x-yc-apigateway-integration: { type: serverless_containers, container_id: bba7j9k2vmr6atr1f805, service_account_id: ajetdut1gi6q8k82ksfi }
  /{file+}:
    get:
      parameters: [{ name: file, in: path, required: true, schema: { type: string } }]
      x-yc-apigateway-integration: { type: object_storage, bucket: $B, object: '{file}', service_account_id: ajeni2tjfr80an8114ab }
G
if $Y serverless api-gateway get smm-game-web-gw >/dev/null 2>&1; then $Y serverless api-gateway update smm-game-web-gw --spec /tmp/game-gw.yaml >/dev/null; else $Y serverless api-gateway create --name smm-game-web-gw --spec /tmp/game-gw.yaml >/dev/null; fi
$Y serverless api-gateway get smm-game-web-gw --format json | python3 -c 'import sys,json;d=json.load(sys.stdin);print("GW",d["id"],d["domain"])'
# /game/ reaches the greedy route as object "game": keep a copy of index.html under that key
T=$($Y iam create-token); curl -sf -o /dev/null -X PUT -H "X-YaCloud-SubjectToken: $T" -H "Content-Type: text/html; charset=utf-8" -H "Cache-Control: no-cache" --data-binary @"$W/game/index.html" "https://storage.yandexcloud.net/$B/game"; unset T
# custom domain (once): yc serverless api-gateway add-domain --name smm-game-web-gw --domain game.smmorbita.ru --certificate-id fpq3sa0itjibsbvbk39c
