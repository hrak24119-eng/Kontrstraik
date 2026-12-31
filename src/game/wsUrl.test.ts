import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isNativeMobileContainer,
  normalizeServerEndpoint,
  resolveWebSocketUrl,
} from './wsUrl';

test('Detects Capacitor Android https://localhost without looping WS', () => {
  const capLoc = { protocol: 'https:', hostname: 'localhost', port: '', host: 'localhost' };
  assert.equal(isNativeMobileContainer(capLoc), true);
  assert.equal(resolveWebSocketUrl(capLoc, ''), null);
});

test('Uses same-origin /ws on PC Electron and Web browsers', () => {
  const pcLoc = { protocol: 'http:', hostname: '127.0.0.1', port: '3000', host: '127.0.0.1:3000' };
  assert.equal(isNativeMobileContainer(pcLoc), false);
  assert.equal(resolveWebSocketUrl(pcLoc, ''), 'ws://127.0.0.1:3000/ws');

  const webLoc = { protocol: 'https:', hostname: 'strikepoint.example.com', port: '', host: 'strikepoint.example.com' };
  assert.equal(isNativeMobileContainer(webLoc), false);
  assert.equal(resolveWebSocketUrl(webLoc, ''), 'wss://strikepoint.example.com/ws');
});

test('Normalizes LAN IPs, ports, and domain URLs cleanly', () => {
  assert.equal(normalizeServerEndpoint('192.168.1.42'), 'ws://192.168.1.42:3000/ws');
  assert.equal(normalizeServerEndpoint('192.168.1.42:3000'), 'ws://192.168.1.42:3000/ws');
  assert.equal(normalizeServerEndpoint('https://arena.example.com'), 'wss://arena.example.com/ws');
  assert.equal(normalizeServerEndpoint('ws://10.0.0.5:8080/ws'), 'ws://10.0.0.5:8080/ws');
});
