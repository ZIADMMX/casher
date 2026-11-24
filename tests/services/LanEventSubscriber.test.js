'use strict';

const http = require('node:http');
const WebSocket = require('ws');
const { LanEventSubscriber } = require('../../electron/services/realtime/LanEventSubscriber');

describe('LanEventSubscriber (Client Real-Time WebSocket Engine)', () => {
  let server;
  let wss;
  let port;
  let subscriber;

  beforeEach((done) => {
    subscriber = new LanEventSubscriber();
    server = http.createServer();
    wss = new WebSocket.Server({ server, path: '/ws' });

    server.listen(0, '127.0.0.1', () => {
      port = server.address().port;
      done();
    });
  });

  afterEach((done) => {
    if (subscriber) {
      subscriber.stop();
    }
    if (wss) {
      wss.close();
    }
    if (server) {
      server.close(() => done());
    } else {
      done();
    }
  });

  test('normalizes HTTP and HTTPS URLs into WSS/WS URLs correctly', () => {
    expect(LanEventSubscriber.normalizeWsUrl('https://192.168.1.20:5443'))
      .toBe('wss://192.168.1.20:5443/ws');
    expect(LanEventSubscriber.normalizeWsUrl('http://192.168.1.15:5000'))
      .toBe('ws://192.168.1.15:5000/ws');
    expect(LanEventSubscriber.normalizeWsUrl('https://kashiear-master:5443/'))
      .toBe('wss://kashiear-master:5443/ws');
    expect(LanEventSubscriber.normalizeWsUrl('')).toBe('');
    expect(LanEventSubscriber.normalizeWsUrl(null)).toBe('');
  });

  test('connects to WebSocket server and receives pushed events in real-time', (done) => {
    const targetUrl = `http://127.0.0.1:${port}`;

    let connectedSocket = null;
    wss.on('connection', (socket) => {
      connectedSocket = socket;
    });

    const unsubscribe = subscriber.addListener((event) => {
      if (event.type === 'SUBSCRIBER_CONNECTED') {
        // Now broadcast a test event from server
        expect(connectedSocket).toBeDefined();
        connectedSocket.send(JSON.stringify({
          type: 'INVENTORY_MUTATED',
          data: { variantId: 42, delta: -2 },
          timestamp: Date.now(),
        }));
      } else if (event.type === 'INVENTORY_MUTATED') {
        expect(event.data.variantId).toBe(42);
        expect(event.data.delta).toBe(-2);
        unsubscribe();
        done();
      }
    });

    subscriber.start(targetUrl);
  });

  test('reports status accurately when connected and after stop', (done) => {
    const targetUrl = `http://127.0.0.1:${port}`;

    expect(subscriber.getStatus().isStopped).toBe(true);
    expect(subscriber.getStatus().isConnected).toBe(false);

    const unsubscribe = subscriber.addListener((event) => {
      if (event.type === 'SUBSCRIBER_CONNECTED') {
        const status = subscriber.getStatus();
        expect(status.isConnected).toBe(true);
        expect(status.isStopped).toBe(false);
        expect(status.targetBaseUrl).toBe(targetUrl);

        subscriber.stop();
        const stoppedStatus = subscriber.getStatus();
        expect(stoppedStatus.isConnected).toBe(false);
        expect(stoppedStatus.isStopped).toBe(true);
        unsubscribe();
        done();
      }
    });

    subscriber.start(targetUrl);
  });
});
