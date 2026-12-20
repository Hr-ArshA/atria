// Serves one plugin folder on localhost for development.
//   npm run plugin:serve -- path/to/plugin [port]
import { createServer } from 'node:http';
import { readFile, realpath } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';

const [folder, port = '4321'] = process.argv.slice(2);
if (!folder) {
  console.error('Usage: npm run plugin:serve -- <plugin folder> [port]');
  process.exit(1);
}
const root = await realpath(folder);
const types = { '.json': 'application/json', '.js': 'text/javascript', '.svg': 'image/svg+xml' };

createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost');
    const file = await realpath(join(root, decodeURIComponent(pathname)));
    if (!file.startsWith(root + sep)) throw new Error('Outside the plugin folder');
    const body = await readFile(file);
    response.writeHead(200, {
      'content-type': types[extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
}).listen(Number(port), '127.0.0.1', () => {
  console.log(`Serving ${root} at http://localhost:${port}/`);
  console.log('In Atria: Settings, Plugins, "Load a plugin you are developing".');
});
