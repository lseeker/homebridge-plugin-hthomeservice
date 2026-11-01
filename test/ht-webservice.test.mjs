import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { setTimeout } from 'node:timers/promises';
import test from 'node:test';
import { HTWebService } from '@yylee/homebridge-hthomeservice/ht';
import { HTWebService as LegacyHTWebService } from '../dist/webservice.js';

const logger = { debug() {}, info() {}, warn() {} };

async function fixture(t, override = () => false, options = {}) {
  const requests = [];
  let logins = 0;
  const server = createServer((request, response) => {
    void (async () => {
      let body = '';
      for await (const chunk of request) {
        body += chunk;
      }
      const entry = {
        method: request.method, path: request.url, cookie: request.headers.cookie,
        body: body ? JSON.parse(body) : undefined,
      };
      requests.push(entry);
      response.setHeader('Content-Type', 'application/json');
      if (await override(entry, response)) {
        return;
      }
      if (entry.path === '/login') {
        logins++;
        await setTimeout(10);
        response.setHeader('Set-Cookie', `connect.sid=session-${logins}; Path=/; Max-Age=3600; HttpOnly`);
        response.end('{}');
      } else if (entry.path === '/proxy/bearer/api/v1/user/danji/household') {
        response.end(JSON.stringify({ resultCode: '100', resultData: {
          danjiList: [{ siteId: 'test-site', dong: '101', ho: '1001', isApproved: true }],
        } }));
      } else if (entry.path === '/getctoctoken') {
        response.end('{}');
      } else {
        response.end(JSON.stringify({ resultStatus: 'success', data: { deviceList: [], statusList: [] } }));
      }
    })().catch((error) => {
      response.statusCode = 500;
      response.end(JSON.stringify({ message: error.message }));
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const client = new HTWebService('test-user', 'test-password', logger, {
    baseUrl: `http://127.0.0.1:${server.address().port}`, ...options,
  });
  t.after(async () => {
    client.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });
  return { client, requests };
}

test('standalone export preserves the previous webservice entry point', () => {
  assert.equal(LegacyHTWebService, HTWebService);
});

test('concurrent device reads share login and pass the new cookie to every first request', async (t) => {
  const { client, requests } = await fixture(t);
  await Promise.all([client.getDevices(), client.getLightState('light-1'), client.getFanState('fan-1')]);
  assert.equal(requests.filter((r) => r.path === '/login').length, 1);
  const login = requests.find((r) => r.path === '/login').body;
  assert.match(login.id, /^U2FsdGVkX1/);
  assert.match(login.password, /^U2FsdGVkX1/);
  assert.equal(login.rememberMe, false);
  assert.deepEqual(requests.find((r) => r.path === '/getctoctoken').body, {
    siteId: 'test-site', dong: '101', ho: '1001', clientId: 'HT-WEB', uuid: '',
  });
  for (const r of requests.filter((r) => r.path.startsWith('/proxy/ctoc/'))) {
    assert.equal(r.cookie, 'connect.sid=session-1');
  }
});

test('expired server session reauthenticates and retries the device request with the new cookie', async (t) => {
  const { client, requests } = await fixture(t, (r, response) => {
    if (r.path === '/proxy/ctoc/devices' && r.cookie === 'connect.sid=session-1') {
      response.statusCode = 401;
      response.end('{}');
      return true;
    }
    return false;
  });
  await client.getDevices();
  assert.equal(requests.filter((r) => r.path === '/login').length, 2);
  assert.equal(requests.at(-1).cookie, 'connect.sid=session-2');
});

test('401 during household authentication fails without waiting for its own authentication task', { timeout: 2000 }, async (t) => {
  const { client, requests } = await fixture(t, (r, response) => {
    if (r.path.includes('/household')) {
      response.statusCode = 401;
      response.end('{}');
      return true;
    }
    return false;
  });
  await assert.rejects(client.getDevices(), /Authentication failed/);
  await assert.rejects(client.getDevices(), /temporarily paused/);
  assert.equal(requests.filter((r) => r.path === '/login').length, 1);
  assert.equal(requests.some((r) => r.path.startsWith('/proxy/ctoc/')), false);
});

test('missing session cookie fails once rather than repeatedly logging in', async (t) => {
  const { client, requests } = await fixture(t, (r, response) => {
    if (r.path === '/login') {
      response.end('{}');
      return true;
    }
    return false;
  });
  await assert.rejects(client.getDevices(), /Authentication failed/);
  assert.equal(requests.filter((r) => r.path === '/login').length, 1);
});

test('device routes and control payloads remain compatible', async (t) => {
  const { client, requests } = await fixture(t);
  await client.putLightPower('light-1', true);
  await client.putFanPower('fan-1', false);
  await client.putFanWind('fan-1', 'mid');
  await client.getHeaterState('heater-1');
  assert.deepEqual(requests.filter((r) => r.path.startsWith('/proxy/ctoc/')).map(({ method, path, body }) => ({
    method, path, body,
  })), [
    { method: 'PUT', path: '/proxy/ctoc/lights/light-1', body: { commandList: [{ command: 'power', value: 'on' }] } },
    { method: 'PUT', path: '/proxy/ctoc/fans/fan-1', body: { commandList: [{ command: 'power', value: 'off' }] } },
    { method: 'PUT', path: '/proxy/ctoc/fans/fan-1', body: { commandList: [{ command: 'wind', value: 'mid' }] } },
    { method: 'GET', path: '/proxy/ctoc/heaters/heater-1', body: undefined },
  ]);
});

test('close cancels an in-flight read and prevents later network requests', async (t) => {
  let started;
  const pending = new Promise((resolve) => {
    started = resolve;
  });
  const { client, requests } = await fixture(t, (r) => {
    if (r.path === '/proxy/ctoc/devices') {
      started();
      return true;
    }
    return false;
  });
  const read = assert.rejects(client.getDevices());
  await pending;
  client.close();
  await read;
  const count = requests.length;
  await assert.rejects(client.getDevices());
  assert.equal(requests.length, count);
});

test('an unresponsive login times out without leaking credentials in its error', async (t) => {
  const { client } = await fixture(t, (r) => r.path === '/login', { requestTimeoutMs: 50 });
  await assert.rejects(client.getDevices(), (error) => {
    assert.match(error.message, /Authentication failed/);
    // got wraps hook failures; the inner authentication error must discard the login request.
    assert.match(error.cause.message, /Authentication failed/);
    assert.equal(error.cause.cause, undefined);
    assert.equal(error.message.includes('test-password'), false);
    return true;
  });
});
