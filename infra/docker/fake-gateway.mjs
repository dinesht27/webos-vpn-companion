import { createServer } from 'node:http';

// Development-only simulation. It never executes network or tunnel commands.
let state = 'disconnected';
createServer((req, res) => {
  res.setHeader('content-type', 'application/json');
  if (req.method === 'GET' && req.url === '/health') {
    res.end(JSON.stringify({ healthy: true, simulated: true }));
  } else if (req.method === 'GET' && req.url === '/status') {
    res.end(JSON.stringify({ state, simulated: true }));
  } else if (req.method === 'POST' && ['/connect', '/disconnect'].includes(req.url ?? '')) {
    state = req.url === '/connect' ? 'connected' : 'disconnected';
    res.end(JSON.stringify({ state, simulated: true }));
  } else {
    res.writeHead(404).end(JSON.stringify({ error: 'not_found' }));
  }
}).listen(8080, '0.0.0.0');
