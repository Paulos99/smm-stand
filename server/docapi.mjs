// Minimal DynamoDB-compatible client for YDB Document API (SigV4, zero dependencies).
import crypto from 'node:crypto';
const hmac = (k, s) => crypto.createHmac('sha256', k).update(s).digest();
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
export const marshal = v => {
  if (v === null || v === undefined) return { NULL: true };
  if (typeof v === 'string') return { S: v };
  if (typeof v === 'number') return { N: String(v) };
  if (typeof v === 'boolean') return { BOOL: v };
  if (Array.isArray(v)) return { L: v.map(marshal) };
  return { M: Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, marshal(x)])) };
};
export const unmarshal = a => {
  if ('S' in a) return a.S; if ('N' in a) return +a.N; if ('BOOL' in a) return a.BOOL; if ('NULL' in a) return null;
  if ('L' in a) return a.L.map(unmarshal); if ('M' in a) return item(a.M); if ('SS' in a) return a.SS; if ('NS' in a) return a.NS.map(Number);
  return null;
};
const item = m => Object.fromEntries(Object.entries(m || {}).map(([k, v]) => [k, unmarshal(v)]));
const mItem = o => marshal(o).M;
export function docapi({ endpoint, accessKeyId, secretAccessKey, region = 'ru-central1' }) {
  const u = new URL(endpoint);
  async function call(op, body) {
    const payload = JSON.stringify(body);
    const now = new Date(); const amz = now.toISOString().replace(/[:-]|\.\d{3}/g, ''); const day = amz.slice(0, 8);
    const headers = { 'content-type': 'application/x-amz-json-1.0', host: u.host, 'x-amz-date': amz, 'x-amz-target': 'DynamoDB_20120810.' + op };
    const signed = Object.keys(headers).sort();
    const canon = ['POST', u.pathname, '', ...signed.map(h => `${h}:${headers[h]}`), '', signed.join(';'), hash(payload)].join('\n');
    const scope = `${day}/${region}/dynamodb/aws4_request`;
    const sts = ['AWS4-HMAC-SHA256', amz, scope, hash(canon)].join('\n');
    const key = hmac(hmac(hmac(hmac('AWS4' + secretAccessKey, day), region), 'dynamodb'), 'aws4_request');
    headers.authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signed.join(';')}, Signature=${crypto.createHmac('sha256', key).update(sts).digest('hex')}`;
    const r = await fetch(endpoint, { method: 'POST', headers, body: payload, signal: AbortSignal.timeout(15000) });
    const t = await r.text(); const j = t ? JSON.parse(t) : {};
    if (!r.ok) throw new Error(`docapi ${op} ${r.status} ${t.slice(0, 200)}`);
    return j;
  }
  return {
    call,
    get: async (t, key) => { const r = await call('GetItem', { TableName: t, Key: mItem(key), ConsistentRead: true }); return r.Item ? item(r.Item) : null; },
    put: (t, o) => call('PutItem', { TableName: t, Item: mItem(o) }),
    del: (t, key) => call('DeleteItem', { TableName: t, Key: mItem(key) }),
    incr: async (t, key, f, by = 1) => { const r = await call('UpdateItem', { TableName: t, Key: mItem(key), UpdateExpression: 'ADD #f :b', ExpressionAttributeNames: { '#f': f }, ExpressionAttributeValues: { ':b': { N: String(by) } }, ReturnValues: 'UPDATED_NEW' }); return +r.Attributes[f].N; },
    scan: async (t, max = 50000) => { const out = []; let s; do { const r = await call('Scan', { TableName: t, ...(s ? { ExclusiveStartKey: s } : {}) }); out.push(...(r.Items || []).map(item)); s = r.LastEvaluatedKey; } while (s && out.length < max); return out; },
  };
}
