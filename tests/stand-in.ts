/** Helpers for tests that run a publish script against a local stand-in for a store. */
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * The ports above 1023 that fetch refuses, see https://fetch.spec.whatwg.org/#bad-port. A system
 * whose free ports start low, at 1024 for example, can give one of them to listen(0).
 */
const BAD_PORTS = new Set([
  1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669,
  6679, 6697, 10080,
]);

/** Listens on a free port that the script's fetch can reach. */
export async function listen(server: Server): Promise<number> {
  for (;;) {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const { port } = server.address() as AddressInfo;
    if (!BAD_PORTS.has(port)) return port;
    server.close();
    await once(server, 'close');
  }
}

/** Runs a script with only these environment variables. */
export function run(script: string[], env: Record<string, string>) {
  return new Promise<{ failed: boolean; output: string }>((done) =>
    execFile(process.execPath, script, { env }, (error, stdout, stderr) =>
      done({ failed: Boolean(error), output: stdout + stderr }),
    ),
  );
}
