
export const config = {
  port: Number(process.env.PORT ?? 3000),

  databaseUrl:
    process.env.DATABASE_URL ??
    'postgres://lab:lab@localhost:5432/orders',

  inventoryUrl:
    process.env.INVENTORY_URL ??
    'http://localhost:3001',

  fxApiUrl:
    (process.env.FX_API_URL ?? 'http://localhost:4000')
      .replace(/\/+$/, ''),

  // Stage 2: Redis caching
  redisUrl:
    process.env.REDIS_URL ??
    'redis://localhost:6379',

  fxCacheTtlSeconds:
    Number(process.env.FX_CACHE_TTL_SECONDS ?? 30),
};
