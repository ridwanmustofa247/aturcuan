#!/usr/bin/env node
/**
 * Webhook GitHub → jalankan scripts/deploy.sh
 * Env:
 *   WEBHOOK_SECRET  (wajib) — sama dengan secret di GitHub webhook
 *   WEBHOOK_PORT    (default 9100) — 9000 sering dipakai project lain di VPS
 *   DEPLOY_SCRIPT   (default /var/www/aturcuan/scripts/deploy.sh)
 *   DEPLOY_BRANCH   (default main) — hanya deploy push ke branch ini
 */
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { timingSafeEqual } from 'node:crypto';

const PORT = Number(process.env.WEBHOOK_PORT || 9100);
const SECRET = process.env.WEBHOOK_SECRET || '';
const DEPLOY_SCRIPT = process.env.DEPLOY_SCRIPT || '/var/www/aturcuan/scripts/deploy.sh';
const BRANCH = process.env.DEPLOY_BRANCH || 'main';

let deploying = false;

function verifySignature(rawBody, signatureHeader) {
  if (!SECRET || !signatureHeader?.startsWith('sha256=')) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', SECRET).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(signatureHeader);
  return a.length === b.length && timingSafeEqual(a, b);
}

function runDeploy() {
  return new Promise((resolve, reject) => {
    const child = spawn('bash', [DEPLOY_SCRIPT], {
      env: {
        ...process.env,
        HOME: process.env.HOME || '/root',
        DEPLOY_BRANCH: BRANCH,
      },
      stdio: 'ignore',
      detached: true,
    });
    child.unref();
    child.on('error', reject);
    resolve();
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
    return;
  }

  if (req.method !== 'POST' || req.url !== '/hooks/deploy') {
    res.writeHead(404);
    res.end('not found');
    return;
  }

  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const rawBody = Buffer.concat(chunks);
  const signature = req.headers['x-hub-signature-256'];

  if (!verifySignature(rawBody, signature)) {
    res.writeHead(401);
    res.end('invalid signature');
    return;
  }

  let payload;
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    res.writeHead(400);
    res.end('bad json');
    return;
  }

  const event = req.headers['x-github-event'];
  if (event === 'ping') {
    res.writeHead(200);
    res.end('pong');
    return;
  }

  if (event !== 'push') {
    res.writeHead(200);
    res.end('ignored');
    return;
  }

  const ref = payload.ref || '';
  if (ref !== `refs/heads/${BRANCH}`) {
    res.writeHead(200);
    res.end(`ignored branch ${ref}`);
    return;
  }

  if (deploying) {
    res.writeHead(200);
    res.end('deploy already running');
    return;
  }

  deploying = true;
  res.writeHead(202);
  res.end('deploy started');

  try {
    await runDeploy();
  } catch (err) {
    console.error('[webhook] failed to start deploy', err);
  } finally {
    // unlock setelah jeda singkat supaya tidak dobel trigger
    setTimeout(() => {
      deploying = false;
    }, 60_000);
  }
});

if (!SECRET) {
  console.error('WEBHOOK_SECRET wajib di-set');
  process.exit(1);
}

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[webhook] listening on 127.0.0.1:${PORT}`);
});
