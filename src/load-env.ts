import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Local development: read .env from the project root (Node's built-in loader,
// no dotenv). Real environment variables always win; in Docker there is no file.
const file = resolve(import.meta.dirname, '../.env');
if (existsSync(file)) process.loadEnvFile(file);
