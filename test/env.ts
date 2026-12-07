/** Test environment. CI overrides the URLs through the environment. */
export const TEST_ENV = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  DATABASE_URL:
    process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/payflow_test',
  REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/1',
  SANDBOX_ENABLED: 'true',
  WEBHOOK_TIMEOUT_MS: '2000',
};
