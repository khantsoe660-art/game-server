const http = require('http');
const crypto = require('crypto');
const rooms = new Map(); // room -> Set of sockets

function frame(op, data) {
  const n = data.length;
  const head = n < 126 ? Buffer.from([0x80 | op, n])
                       : Buffer.from([0x80 | op, 126, n >> 8, n & 255]);
  return Buffer.concat([head, data]);
}

const server = http.createServer((req, res) => res.end('OK'));

server.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) return sock.destroy();
  const accept = crypto.createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\n' +
    'Connection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');

  const room = new URL(req.url, 'http://x').searchParams.get('room') || '1';
  if (!rooms.has(room)) rooms.set(room, new Set());
  rooms.get(room).add(sock);

  let buf = Buffer.alloc(0);
  sock.on('data', d => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 2) {
      const op = buf[0] & 15;
      let len = buf[1] & 127, off = 2;
      if (!(buf[1] & 128) || len === 127) return sock.destroy();
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2); off = 4;
      }
      if (buf.length < off + 4 + len) return;
      const mask = buf.subarray(off, off + 4);
      const data = Buffer.from(buf.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < len; i++) data[i] ^= mask[i % 4];
      buf = buf.subarray(off + 4 + len);

      if (op === 8) return sock.end();
      if (op === 9) sock.write(frame(10, data));
      if (op === 1) {
        for (const other of rooms.get(room) || []) {
          if (other !== sock) other.write(frame(1, data));
        }
      }
    }
  });
  const leave = () => {
    const set = rooms.get(room);
    if (!set) return;
    set.delete(sock);
    if (!set.size) rooms.delete(room);
  };
  sock.on('error', leave);
  sock.on('close', leave);
  sock.on('end', () => { leave(); sock.end(); });
});

server.listen(process.env.PORT || 3000, '0.0.0.0');
