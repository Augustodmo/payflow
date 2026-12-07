import { loadEnv } from './env.js';

const required = {
  DATABASE_URL: 'postgres://localhost/payflow',
  REDIS_URL: 'redis://localhost:6379',
};

describe('loadEnv', () => {
  it('applies defaults', () => {
    const env = loadEnv(required);
    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3000,
      SANDBOX_ENABLED: true,
      PIX_DEFAULT_EXPIRATION_SECONDS: 1800,
      WEBHOOK_MAX_ATTEMPTS: 8,
    });
  });

  it('coerces strings from the environment', () => {
    const env = loadEnv({ ...required, PORT: '8080', SANDBOX_ENABLED: 'false' });
    expect(env.PORT).toBe(8080);
    expect(env.SANDBOX_ENABLED).toBe(false);
  });

  it('lists every problem at once', () => {
    expect(() => loadEnv({ NODE_ENV: 'staging' })).toThrow(
      /NODE_ENV[\s\S]*DATABASE_URL[\s\S]*REDIS_URL/,
    );
  });
});
