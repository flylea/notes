import { envSchema } from './env.validation.js';

/**
 * 把校验后的环境变量整理成有层级的应用配置。
 * 使用 ConfigService.get('redis.url') 这样的路径读取。
 */
export const configuration = () => {
  const env = envSchema.parse(process.env);

  return {
    environment: env.NODE_ENV,
    port: env.PORT,
    corsOrigins: env.CORS_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    database: {
      url: env.DATABASE_URL,
      directUrl: env.DIRECT_URL ?? env.DATABASE_URL,
    },
    redis: {
      url: env.REDIS_URL,
    },
    jwt: {
      secret: env.JWT_SECRET,
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
      accessTtl: env.JWT_ACCESS_TTL,
      refreshTtl: env.JWT_REFRESH_TTL,
      refreshAbsoluteTtl: env.JWT_REFRESH_ABSOLUTE_TTL,
    },
    throttle: {
      ttl: env.THROTTLE_TTL,
      limit: env.THROTTLE_LIMIT,
    },
    uploads: {
      dir: env.UPLOAD_DIR,
      maxBytes: env.UPLOAD_MAX_BYTES,
    },
  };
};

export type AppConfig = ReturnType<typeof configuration>;
