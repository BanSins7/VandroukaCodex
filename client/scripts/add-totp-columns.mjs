import pg from 'pg';
const { Client } = pg;
const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await client.connect();
await client.query('ALTER TABLE cms.admin_users ADD COLUMN IF NOT EXISTS totp_enabled boolean NOT NULL DEFAULT false');
await client.query('ALTER TABLE cms.admin_users ADD COLUMN IF NOT EXISTS totp_secret text');
await client.end();
console.log('totp columns OK');
