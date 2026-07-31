import 'dotenv/config';
import { createClient } from 'redis';

if (process.env.CACHE_ENABLED !== 'true') {
  console.log('Cache dinonaktifkan (CACHE_ENABLED bukan true).');
  process.exit(0);
}

if (!process.env.REDIS_URL) {
  console.error('REDIS_URL wajib diisi saat CACHE_ENABLED=true.');
  process.exit(1);
}

const client = createClient({
  url: process.env.REDIS_URL,
  disableOfflineQueue: true,
  socket: {
    connectTimeout: 2_000,
    reconnectStrategy: false,
  },
});
client.on('error', () => undefined);

const prefix = process.env.CACHE_PREFIX?.trim() || 'aturcuan';
const key = `${prefix}:health:${process.pid}`;

try {
  await client.connect();
  await client.set(key, '1', { EX: 10 });
  const [value] = await client.mGet([key]);
  const incremented = await client.incr(key);
  await client.del(key);

  if (value !== '1' || incremented !== 2) {
    throw new Error('hasil operasi cache tidak sesuai');
  }
  console.log('Cache OK: koneksi, autentikasi, baca, tulis, dan invalidasi berfungsi.');
} catch (error) {
  console.error(
    `Cache gagal: ${error instanceof Error ? error.message : 'kesalahan tidak diketahui'}`
  );
  process.exitCode = 1;
} finally {
  if (client.isOpen) await client.quit().catch(() => client.destroy());
}
