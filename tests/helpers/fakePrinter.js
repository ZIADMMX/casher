// A stand-in for a network thermal receipt printer (port 9100). It listens on localhost,
// swallows whatever bytes the app sends and decodes them the way a real ESC/POS printer
// would, so a test can assert what the cashier would actually see: the text, whether the
// drawer kicked, and whether the paper was cut, in order.
const net = require('node:net');

// Decode an ESC/POS byte stream into ordered events.
function decode(bytes) {
  const events = [];
  let text = [];
  const flush = () => {
    if (text.length) events.push({ type: 'text', value: Buffer.from(text).toString('utf8'), bytes: Buffer.from(text) });
    text = [];
  };
  for (let i = 0; i < bytes.length;) {
    const b = bytes[i];
    if (b === 0x1b) { // ESC
      flush();
      const c = bytes[i + 1];
      if (c === 0x40) { events.push({ type: 'init' }); i += 2; }
      else if (c === 0x70) { events.push({ type: 'drawer', pin: bytes[i + 2] === 1 ? 5 : 2 }); i += 5; }
      else if (c === 0x74) { events.push({ type: 'codepage', page: bytes[i + 2] }); i += 3; }
      else if (c === 0x61 || c === 0x45 || c === 0x64) { events.push({ type: 'format', cmd: c }); i += 3; }
      else i += 2;
    } else if (b === 0x1d) { // GS
      flush();
      const c = bytes[i + 1];
      if (c === 0x56) { // GS V m [n]: cut
        const m = bytes[i + 2];
        events.push({ type: 'cut', feed: m === 65 || m === 66 });
        i += m === 65 || m === 66 ? 4 : 3;
      } else if (c === 0x21) { events.push({ type: 'format', cmd: c }); i += 3; }
      else i += 2;
    } else {
      text.push(b);
      i += 1;
    }
  }
  flush();
  return events;
}

// mode: 'ok' accepts jobs; 'reset' drops the connection as soon as it opens (cable pulled, printer rebooting).
function startFakePrinter({ mode = 'ok' } = {}) {
  const chunks = [];
  let open = 0;
  let seen = 0;
  const server = net.createServer((socket) => {
    seen += 1;
    open += 1;
    socket.on('close', () => { open -= 1; });
    if (mode === 'reset') { socket.destroy(); return; }
    socket.on('data', (chunk) => chunks.push(chunk));
    socket.on('error', () => {});
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        ip: '127.0.0.1',
        port: server.address().port,
        received: () => Buffer.concat(chunks),
        events: () => decode(Buffer.concat(chunks)),
        // What the paper would show, minus control codes.
        printedText: () => decode(Buffer.concat(chunks)).filter((e) => e.type === 'text').map((e) => e.value).join(''),
        // The app resolves once its bytes are written; this waits until the printer has them all.
        idle: async (jobs = 1) => {
          const stop = Date.now() + 2000;
          while ((seen < jobs || open > 0) && Date.now() < stop) await new Promise((r) => setTimeout(r, 5));
        },
        clear: () => { chunks.length = 0; },
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

// A port nothing listens on: printer switched off or unplugged.
async function deadPort() {
  const printer = await startFakePrinter();
  const { port } = printer;
  await printer.close();
  return port;
}

module.exports = { startFakePrinter, deadPort, decode };
