/** Builds the app and serves it on this computer only. */
import { createServer } from 'node:http';
import { buildApp } from './build.js';

const PORT = 5265;
createServer(async (_request, response) => {
  try {
    const html = await buildApp();
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    response.end(html);
  } catch (error) {
    response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    response.end(String(error));
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Open http://localhost:${PORT}`));
