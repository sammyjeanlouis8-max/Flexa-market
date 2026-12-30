import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import WebSocket, { WebSocketServer } from 'ws';

test('ws transport accepts local handshake, message, ping/pong and normal close', { timeout: 15000 }, async (t) => {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  t.after(async () => {
    for (const peer of server.clients) peer.terminate();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });
  await once(server, 'listening');
  const connection = once(server, 'connection');
  const client = new WebSocket('ws://127.0.0.1:' + server.address().port);
  t.after(() => client.terminate());
  await once(client, 'open');
  const [peer] = await connection;
  const received = once(peer, 'message');
  client.send('flexa-local-qa');
  assert.equal((await received)[0].toString(), 'flexa-local-qa');
  const reply = once(client, 'message');
  peer.send('ack');
  assert.equal((await reply)[0].toString(), 'ack');
  const pong = once(client, 'pong');
  client.ping('health');
  assert.equal((await pong)[0].toString(), 'health');
  const closed = once(client, 'close');
  client.close(1000);
  assert.equal((await closed)[0], 1000);
});
