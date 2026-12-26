export const config = {
  port: Number(process.env.PORT || 3000),
  jwtSecret: process.env.JWT_SECRET || 'dev-insecure-secret',
  isProd: process.env.NODE_ENV === 'production',
  adminUsername: (process.env.ADMIN_USERNAME || '').toLowerCase(),
  cookieName: 'quess_token',
};
if (config.isProd && config.jwtSecret === 'dev-insecure-secret') {
  console.warn('[QUESS] WARNING: JWT_SECRET is not set. Set a long random secret in production!');
}
