function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set`);
  }
  return value;
}

export const config = {
  port: Number(process.env.PORT || 3001),
  databaseUrl: requiredEnv('DATABASE_URL'),
  jwtSecret: requiredEnv('JWT_SECRET'),
  partnerApiKey:
    process.env.PARTNER_API_KEY || 'catraca-partner-key-dev-2026',
  gatewayFastMinMs: Number(process.env.GATEWAY_FAST_MIN_MS || 2000),
  gatewayFastMaxMs: Number(process.env.GATEWAY_FAST_MAX_MS || 3500),
  gatewaySlowMinMs: Number(process.env.GATEWAY_SLOW_MIN_MS || 31000),
  gatewaySlowMaxMs: Number(process.env.GATEWAY_SLOW_MAX_MS || 36000),
  gatewayPollMs: Number(process.env.GATEWAY_POLL_MS || 400)
};
