import 'server-only';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const GOOGLE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/oauth2/v3/certs'),
);

export async function verifyGooglePubSubRequest(req: Request) {
  const audience = process.env.GOOGLE_PLAY_PUBSUB_AUDIENCE?.trim();
  const serviceAccount = process.env.GOOGLE_PLAY_PUBSUB_SERVICE_ACCOUNT?.trim().toLowerCase();
  if (!audience || !serviceAccount) {
    throw new Error('Autentikasi Google Pub/Sub belum dikonfigurasi');
  }

  const authorization = req.headers.get('authorization') || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    throw new Error('Token autentikasi Google Pub/Sub tidak ada');
  }

  const { payload } = await jwtVerify(match[1], GOOGLE_JWKS, {
    algorithms: ['RS256'],
    audience,
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
  });

  const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : '';
  const emailVerified =
    payload.email_verified === true || payload.email_verified === 'true';
  if (!emailVerified || email !== serviceAccount) {
    throw new Error('Identitas Google Pub/Sub tidak diizinkan');
  }

  return payload;
}
