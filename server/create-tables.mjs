import { docapi } from './docapi.mjs';
const c = docapi({ endpoint: process.env.YDB_DOCAPI_ENDPOINT, accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY });
const have = (await c.call('ListTables', {})).TableNames || [];
for (const [t, k] of [['stand_sessions', 'token_hash'], ['stand_events', 'id'], ['stand_feedback', 'id'], ['stand_kv', 'k']]) {
  if (have.includes(t)) { console.log('exists', t); continue; }
  await c.call('CreateTable', { TableName: t, AttributeDefinitions: [{ AttributeName: k, AttributeType: 'S' }], KeySchema: [{ AttributeName: k, KeyType: 'HASH' }], BillingMode: 'PAY_PER_REQUEST' });
  console.log('created', t);
}
try { await c.call('UpdateTimeToLive', { TableName: 'stand_sessions', TimeToLiveSpecification: { AttributeName: 'ttl', Enabled: true } }); console.log('ttl ok'); } catch (e) { console.log('ttl skip', e.message.slice(0, 80)); }
await c.put('stand_kv', { k: 'selftest', n: 1, at: Date.now() }); console.log('rw', JSON.stringify(await c.get('stand_kv', { k: 'selftest' })).length > 5);
