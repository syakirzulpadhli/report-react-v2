import dotenv from 'dotenv';
import mysql from 'mysql2/promise';
import { runSeed } from './seed.js';
dotenv.config();
const reset = async () => {
    const dbName = process.env.DB_NAME ?? 'reporting_db';
    const connection = await mysql.createConnection({
        host: process.env.DB_HOST ?? 'localhost',
        user: process.env.DB_USER ?? 'root',
        password: process.env.DB_PASSWORD ?? '',
        port: Number(process.env.DB_PORT ?? 3306),
        multipleStatements: true,
    });
    await connection.query(`DROP DATABASE IF EXISTS \`${dbName}\``);
    await connection.end();
    await runSeed();
};
reset().catch((error) => {
    console.error('Reset failed', error);
    process.exit(1);
});
