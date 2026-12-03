function databaseConfig(env = process.env) {
    if (!env.DATABASE_URL) {
        return {
            user: env.DB_USER || 'postgres',
            host: env.DB_HOST || 'localhost',
            database: env.DB_NAME || 'magic_doors',
            password: env.DB_PASSWORD || 'admin123',
            port: parseInt(env.DB_PORT, 10) || 5432,
        };
    }

    const url = new URL(env.DATABASE_URL);
    if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
        throw new Error('DATABASE_URL debe ser una URL de PostgreSQL');
    }
    const mode = url.searchParams.get('sslmode');
    if (url.searchParams.getAll('sslmode').length > 1 || (mode && mode !== 'require' && mode !== 'verify-full')) {
        throw new Error('DATABASE_URL debe utilizar TLS con verificación del servidor');
    }
    for (const param of ['ssl', 'sslcert', 'sslkey', 'sslrootcert', 'uselibpqcompat']) {
        if (url.searchParams.has(param)) {
            throw new Error(`Configura TLS fuera de DATABASE_URL: parámetro ${param} no permitido`);
        }
    }
    url.searchParams.delete('sslmode');

    const ssl = { rejectUnauthorized: true };
    if (env.DB_SSL_CA) ssl.ca = env.DB_SSL_CA.replace(/\\n/g, '\n');
    return { connectionString: url.toString(), ssl };
}

module.exports = databaseConfig;
