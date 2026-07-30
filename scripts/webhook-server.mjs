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
const MAX_BODY_BYTES = 1024 * 1024;
const DELIVERY_TTL_MS = 60 * 60 * 1000;

let deploying = false;
const acceptedDeliveries = new Map();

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
        DEPLOY_BRANCH: BRANCH,
      },
      stdio: 'ignore',
      detached: false,
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Deploy process exited with code ${code}`));
    });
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

  if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
    res.writeHead(415);
    res.end('content type must be application/json');
    return;
  }
  const declaredLength = Number(req.headers['content-length'] || 0);
  if (!Number.isSafeInteger(declaredLength) || declaredLength < 0 || declaredLength > MAX_BODY_BYTES) {
    res.writeHead(413);
    res.end('payload too large');
    return;
  }

  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    totalBytes += chunk.length;
    if (totalBytes > MAX_BODY_BYTES) {
      res.writeHead(413);
      res.end('payload too large');
      req.destroy();
      return;
    }
    chunks.push(chunk);
  }
  const rawBody = Buffer.concat(chunks);
  const signature = req.headers['x-hub-signature-256'];

  if (!verifySignature(rawBody, signature)) {
    res.writeHead(401);
    res.end('invalid signature');
    return;
  }

  const deliveryId = String(req.headers['x-github-delivery'] || '');
  if (!/^[a-f0-9-]{32,64}$/i.test(deliveryId)) {
    res.writeHead(400);
    res.end('invalid delivery id');
    return;
  }
  const now = Date.now();
  for (const [id, acceptedAt] of acceptedDeliveries) {
    if (now - acceptedAt > DELIVERY_TTL_MS) acceptedDeliveries.delete(id);
  }
  if (acceptedDeliveries.has(deliveryId)) {
    res.writeHead(200);
    res.end('duplicate delivery ignored');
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
  acceptedDeliveries.set(deliveryId, now);
  res.writeHead(202);
  res.end('deploy started');

  try {
    await runDeploy();
  } catch (err) {
    console.error('[webhook] failed to start deploy', err);
  } finally {
    deploying = false;
  }
});

if (
  SECRET.length < 32 ||
  /(change|replace|example|ganti|dev-only|your-secret)/i.test(SECRET)
) {
  console.error('WEBHOOK_SECRET wajib acak, minimal 32 karakter, dan bukan placeholder');
  process.exit(1);
}
if (!Number.isSafeInteger(PORT) || PORT < 1024 || PORT > 65535) {
  console.error('WEBHOOK_PORT tidak valid');
  process.exit(1);
}
if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,119}$/.test(BRANCH) || BRANCH.includes('..')) {
  console.error('DEPLOY_BRANCH tidak valid');
  process.exit(1);
}

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[webhook] listening on 127.0.0.1:${PORT}`);
});
