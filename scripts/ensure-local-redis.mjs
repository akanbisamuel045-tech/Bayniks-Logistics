import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';

function loadRedisUrl() {
  if (process.env.REDIS_URL) return process.env.REDIS_URL;
  const envCandidates = [
    path.resolve(process.cwd(), 'apps/api/.env'),
    path.resolve(process.cwd(), '.env'),
  ];
  for (const envPath of envCandidates) {
    if (!fs.existsSync(envPath)) continue;
    const raw = fs.readFileSync(envPath, 'utf8');
    const match = raw.match(/^\s*REDIS_URL\s*=\s*(.+)\s*$/m);
    if (match && match[1]) {
      return match[1].trim().replace(/^["']|["']$/g, '');
    }
  }
  return 'redis://127.0.0.1:6379';
}

function probePort(host, port, timeoutMs = 300) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const timer = setTimeout(() => {
      socket.destroy();
      resolve(false);
    }, timeoutMs);
    socket.once('connect', () => {
      clearTimeout(timer);
      socket.end();
      resolve(true);
    });
    socket.once('error', () => {
      clearTimeout(timer);
      resolve(false);
    });
  });
}

function findWinGetRedisDir() {
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) return null;
  const packagesDir = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
  if (!fs.existsSync(packagesDir)) return null;
  const entries = fs.readdirSync(packagesDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith('taizod1024.redis-windows-fork')) continue;
    const candidate = path.join(packagesDir, entry.name);
    if (fs.existsSync(path.join(candidate, 'redis-server.exe'))) {
      return candidate;
    }
  }
  return null;
}

async function main() {
  const redisUrl = loadRedisUrl();
  let host = '127.0.0.1';
  let port = 6379;
  try {
    const parsed = new URL(redisUrl);
    host = parsed.hostname || '127.0.0.1';
    port = parsed.port ? Number.parseInt(parsed.port, 10) : 6379;
  } catch {
    // keep defaults
  }

  if (host !== '127.0.0.1' && host !== 'localhost') {
    process.exit(0);
  }

  if (await probePort(host, port)) {
    console.log(`[redis:ensure] Redis already listening on ${host}:${port}`);
    process.exit(0);
  }

  if (process.platform === 'win32') {
    const pkgDir = findWinGetRedisDir();
    if (!pkgDir) {
      console.log(
        '[redis:ensure] Local WinGet Redis package not found; install Redis or configure hosted REDIS_URL.'
      );
      process.exit(0);
    }

    const args = fs.existsSync(path.join(pkgDir, 'redis.conf')) ? ['redis.conf'] : [];
    const child = spawn(path.join(pkgDir, 'redis-server.exe'), args, {
      cwd: pkgDir,
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();

    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      if (await probePort(host, port)) {
        console.log(`[redis:ensure] Auto-started local Redis on ${host}:${port}`);
        process.exit(0);
      }
      await new Promise((r) => setTimeout(r, 200));
    }

    console.log('[redis:ensure] Started redis-server.exe; waiting on port check timed out.');
    process.exit(0);
  }

  console.log('[redis:ensure] Non-Windows host with closed Redis port; ensure redis-server is running.');
}

void main();
