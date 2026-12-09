/**
 * Переменные окружения для тестов. lib/env.ts читает process.env при импорте,
 * поэтому значения задаются до загрузки тестовых модулей.
 */
process.env.BASE_URL = "http://localhost:3000";
process.env.AUTH_SECRET = "test-secret-0123456789abcdef0123456789";
process.env.APP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
process.env.DATABASE_URL = "file:./data/test.db";
process.env.ALLOW_PRIVATE_NETWORKS = "false";
// Allowlist для проверки CIDR: IPv4-подсеть и IPv6-подсеть.
process.env.ALLOWED_HOSTS = "192.168.50.0/24,fd00::/8";
