import bcrypt from "bcryptjs";
import { randomUUID } from "crypto";
import fs from "fs/promises";
import path from "path";
import mysql from "mysql2/promise";
import { fileURLToPath } from "url";
import pool from "./db.js";
import { dbConfig } from "./config.js";
const RANKS = [
    { short: "JEN", full: "Jeneral", description: "General" },
    {
        short: "LT JEN",
        full: "Leftenan Jeneral",
        description: "Lieutenant General",
    },
    { short: "MEJ JEN", full: "Mejar Jeneral", description: "Major General" },
    {
        short: "BRIG JEN",
        full: "Brigedier Jeneral",
        description: "Brigadier General",
    },
    { short: "KOL", full: "Kolonel", description: "Colonel" },
    {
        short: "LT KOL",
        full: "Leftenan Kolonel",
        description: "Lieutenant Colonel",
    },
    { short: "MEJ", full: "Mejar", description: "Major" },
    { short: "KAPT", full: "Kapten", description: "Captain" },
    { short: "LT", full: "Leftenan", description: "Lieutenant" },
    { short: "LT MUDA", full: "Leftenan Muda", description: "Second Lieutenant" },
    { short: "PK", full: "Pegawai Kadet", description: "Cadet Officer" },
    { short: "PW1", full: "Pegawai Waran 1", description: "Warrant Officer 1" },
    { short: "PW2", full: "Pegawai Waran 2", description: "Warrant Officer 2" },
    { short: "SM", full: "Sarjan Mejar", description: "Sergeant Major" },
    { short: "SJN", full: "Sarjan", description: "Sergeant" },
    { short: "KPL", full: "Koperal", description: "Corporal" },
    { short: "L/KPL", full: "Lans Koperal", description: "Lance Corporal" },
    { short: "PBT", full: "Prebet", description: "Private" },
    { short: "AWAM", full: "Awam", description: "Civilian" },
];
const normalizeRank = (raw) => {
    const value = raw.toLowerCase();
    if (value.includes("brig"))
        return "BRIG JEN";
    if (value.startsWith("kol"))
        return "KOL";
    if (value.startsWith("mej"))
        return "MEJ";
    if (value.startsWith("pw i"))
        return "PW1";
    if (value.startsWith("pw ii"))
        return "PW2";
    if (value.startsWith("sjn"))
        return "SJN";
    if (value.includes("lkpl"))
        return "L/KPL";
    if (value.startsWith("pbt"))
        return "PBT";
    if (value.includes("awam"))
        return "AWAM";
    return raw;
};
const SALUTATIONS = [
    { short: "Dr", full: "Doctor", description: "Medical or academic title" },
    { short: "Hjh", full: "Hajah", description: "Female pilgrim to Mecca" },
    { short: "Hj", full: "Haji", description: "Male pilgrim to Mecca" },
    { short: "Prof", full: "Professor", description: "Academic title" },
    { short: "Ir", full: "Ingenieur", description: "Registered engineer" },
    { short: "Dato’", full: "Dato’", description: "Honorific title" },
    { short: "Datin", full: "Datin", description: "Honorific title" },
    { short: "Tan Sri", full: "Tan Sri", description: "Honorific title" },
    { short: "Puan", full: "Puan", description: "Madam" },
    { short: "Encik", full: "Encik", description: "Mr." },
    { short: "Cik", full: "Cik", description: "Ms." },
];
const monthMap = {
    jan: 1,
    feb: 2,
    mar: 3,
    apr: 4,
    may: 5,
    jun: 6,
    jul: 7,
    aug: 8,
    sep: 9,
    oct: 10,
    nov: 11,
    dec: 12,
};
const pad2 = (value) => String(value).padStart(2, "0");
const normalizeBirthDate = (value) => {
    if (!value)
        return null;
    const trimmed = value.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed))
        return trimmed;
    const alphaMatch = trimmed.match(/^(\d{1,2})-([A-Za-z]{3,})-(\d{4})$/);
    if (alphaMatch) {
        const day = Number(alphaMatch[1]);
        const monthKey = alphaMatch[2].slice(0, 3).toLowerCase();
        const month = monthMap[monthKey];
        const year = Number(alphaMatch[3]);
        if (month && year) {
            return `${year}-${pad2(month)}-${pad2(day)}`;
        }
    }
    const numericMatch = trimmed.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
    if (numericMatch) {
        const day = Number(numericMatch[1]);
        const month = Number(numericMatch[2]);
        const year = Number(numericMatch[3]);
        if (month >= 1 && month <= 12) {
            return `${year}-${pad2(month)}-${pad2(day)}`;
        }
    }
    return trimmed;
};
const detectSalutations = (name, rankRaw) => {
    const combined = `${name} ${rankRaw}`.toLowerCase();
    const found = new Set();
    for (const salutation of SALUTATIONS) {
        if (combined.includes(salutation.short.toLowerCase())) {
            found.add(salutation.short);
        }
        if (combined.includes(salutation.full.toLowerCase())) {
            found.add(salutation.short);
        }
    }
    if (found.has("Hjh") && !found.has("Hj")) {
        found.add("Hj");
    }
    return Array.from(found);
};
const stripSalutation = (name) => {
    let trimmed = name.trim();
    let changed = true;
    while (changed) {
        changed = false;
        for (const salutation of SALUTATIONS) {
            const pattern = new RegExp(`^(${salutation.short}|${salutation.full})\\.?\\s+`, "i");
            if (pattern.test(trimmed)) {
                trimmed = trimmed.replace(pattern, "").trim();
                changed = true;
            }
        }
    }
    return trimmed;
};
const seedUsers = [
    {
        idNumber: "3007921",
        rankRaw: "Brig Jen (Dr)",
        name: "Faridzal Harrymen bin Mohd Din",
        role: "Ketua Jabatan",
        phone: "0166633524",
        email: "faridzal.harrymen@gmail.com",
        birthDate: "12-Jan-1972",
    },
    {
        idNumber: "3009387",
        rankRaw: "Kol (Dr)",
        name: "Hjh Aeriza binti Dato' Mohd Yusak",
        role: "Pakar Perubatan Keluarga",
        phone: "0122660264",
        email: "redapple25678@gmail.com",
        birthDate: "25-Jun-1978",
    },
    {
        idNumber: "3010573",
        rankRaw: "Kol (Dr)",
        name: "Nurzeti binti Shaik Ahmad",
        role: "Pakar Perubatan Keluarga",
        phone: "0122241790",
        email: "drzeti@gmail.com",
        birthDate: "22-Jan-1978",
    },
    {
        idNumber: "3011527",
        rankRaw: "Kol (Dr)",
        name: "Nurashikin Binti Jamaludin",
        role: "Pakar Perubatan Keluarga",
        phone: "0193133258",
        email: "drnurash.jpthattm@gmail.com",
        birthDate: "22-Aug-1982",
    },
    {
        idNumber: "3015506",
        rankRaw: "Mej",
        name: "Azhar bin Shaari",
        role: "Peg Tadbir",
        phone: "0183706920",
        email: "syafiq3313@gmail.com",
        birthDate: "26-Sep-1982",
    },
    {
        idNumber: "5004530",
        rankRaw: "PW I",
        name: "Norhadzlina binti Abdul Jalil",
        role: "Penyelia Jabatan",
        phone: "0189484530",
        email: "hadzlinashaz@gmail.com",
        birthDate: "6-Jan-1984",
    },
    {
        idNumber: "5004923",
        rankRaw: "PW II",
        name: "Nuurrenah binti Che Lah",
        role: "Lem Perubatan",
        phone: "01129140808",
        email: "nurinchelah@gmail.com",
        birthDate: "9-Feb-1985",
    },
    {
        idNumber: "1178820",
        rankRaw: "Sjn",
        name: "Muhamad Amsyar bin Mohd Amran",
        role: "SOP",
        phone: "0129204064",
        email: "muhamadamsyar0204@gmail.com",
        birthDate: "2-Apr-1992",
    },
    {
        idNumber: "1159355",
        rankRaw: "Sjn",
        name: "Irwan Syah Bin Mohmad Rami",
        role: "TATADEMMOT",
        phone: "0134292494",
        email: "irwansyah9355@gmail.com",
        birthDate: "12-Mar-1989",
    },
    {
        idNumber: "5007747",
        rankRaw: "Sjn",
        name: "Kaviarasi a/p Devananthan",
        role: "Misi / Kursus Luar",
        phone: "014-3031901",
        email: "kaviarasi25011990@gmail.com",
        birthDate: "25-Jan-1990",
    },
    {
        idNumber: "1175297",
        rankRaw: "LKpl",
        name: "Mohd Syarul Halme bin Azmi",
        role: "Misi / Kursus Luar",
        phone: "0182525217",
        email: "sukasukaboyz@gmail.com",
        birthDate: "28-Sep-1991",
    },
    {
        idNumber: "1220417",
        rankRaw: "Pbt",
        name: "Mohamad Syakir Zulpadhli bin Mat Senu",
        role: "Staf Informatik Kesihatan",
        phone: "0136229480",
        email: "syakir.zulpadhli@gmail.com",
        birthDate: "4-Sep-2001",
    },
    {
        idNumber: "1223022",
        rankRaw: "Pbt",
        name: "Muhammad Faiz Faisal bin Abd Aziz",
        role: "SOP",
        phone: "0179665369",
        email: "faizfaisal2002@gmail.com",
        birthDate: "9-Jul-2002",
    },
    {
        idNumber: "1226002",
        rankRaw: "Pbt",
        name: "Noorzaidie bin Hassan",
        role: "TATADEMMOT",
        phone: "0102631654",
        email: "zaidiejdi@gmail.com",
        birthDate: "13-11-2005",
    },
    {
        idNumber: "920215115780",
        rankRaw: "Awam",
        name: "Siti Nurdiana binti Mohd Safeei",
        role: "Audiometri/ Vaksinasi",
        phone: "0132862131",
        email: "dianafyein92@gmail.com",
        birthDate: "15-Feb-1992",
    },
    {
        idNumber: "940408025763",
        rankRaw: "Awam",
        name: "Muhammad Nor Hussaini bin Ahmad Tarmizi",
        role: "Makmal",
        phone: "0134268836",
        email: "norhussaini@moh.gov.my",
        birthDate: "8-Apr-1994",
    },
    {
        idNumber: "720401025678",
        rankRaw: "Awam",
        name: "Rosidah binti Baharom",
        role: "Pem Tadbir",
        phone: "0192538524",
        email: "shidah.baharom@gmail.com",
        birthDate: "1-Apr-1972",
    },
    {
        idNumber: "841213016521",
        rankRaw: "Awam",
        name: "Mohd Fairus Idwan bin Mohd Nazar",
        role: "Pem Operasi",
        phone: "0197765715",
        email: "yamatayuss@gmail.com",
        birthDate: "13-Dec-1984",
    },
];
export const runSeed = async () => {
    const dbName = dbConfig.database ?? "reporting_db";
    const schemaPath = path.resolve(process.cwd(), "sql", "schema.sql");
    const schemaSql = await fs.readFile(schemaPath, "utf-8");
    const { database: _database, ...schemaConfig } = dbConfig;
    const schemaConnection = await mysql.createConnection({
        ...schemaConfig,
        multipleStatements: true,
    });
    await schemaConnection.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\``);
    await schemaConnection.query(`USE \`${dbName}\``);
    await schemaConnection.query(schemaSql);
    await schemaConnection.end();
    const passwordHash = await bcrypt.hash("password", 10);
    for (const salutation of SALUTATIONS) {
        await pool.query("INSERT IGNORE INTO salutations (short_label, full_label, description) VALUES (?, ?, ?)", [salutation.short, salutation.full, salutation.description ?? null]);
    }
    const [salutationRows] = await pool.query("SELECT id, short_label, full_label, description FROM salutations");
    const salutationMap = new Map(salutationRows.map((row) => [row.short_label, row.id]));
    for (const rank of RANKS) {
        await pool.query("INSERT IGNORE INTO ranks (short_label, full_label, description) VALUES (?, ?, ?)", [rank.short, rank.full, rank.description ?? null]);
    }
    const [rankRows] = await pool.query("SELECT id, short_label, full_label FROM ranks");
    const rankMap = new Map(rankRows.map((row) => [row.short_label, row.id]));
    for (const user of seedUsers) {
        const [existing] = await pool.query("SELECT id FROM users WHERE id_number = ? LIMIT 1", [user.idNumber]);
        if (existing.length > 0)
            continue;
        const rankLabel = normalizeRank(user.rankRaw);
        let rankId = rankMap.get(rankLabel);
        if (!rankId) {
            const [insertRank] = await pool.query("INSERT INTO ranks (short_label, full_label, description) VALUES (?, ?, ?)", [rankLabel, rankLabel, null]);
            rankId = insertRank.insertId;
            rankMap.set(rankLabel, rankId);
        }
        const salutationLabels = detectSalutations(user.name, user.rankRaw);
        const userId = randomUUID();
        await pool.query(`INSERT INTO users (
        id,
        id_number,
        rank_id,
        name,
        role,
        phone,
        email,
        birth_date,
        password_hash
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
            userId,
            user.idNumber,
            rankId ?? null,
            stripSalutation(user.name),
            user.role,
            user.phone,
            user.email,
            normalizeBirthDate(user.birthDate),
            passwordHash,
        ]);
        for (const label of salutationLabels) {
            const salutationId = salutationMap.get(label);
            if (!salutationId)
                continue;
            await pool.query("INSERT IGNORE INTO user_salutations (user_id, salutation_id) VALUES (?, ?)", [userId, salutationId]);
        }
    }
    console.log("Seed complete.");
    await pool.end();
};
const resetDatabase = async () => {
    const dbName = dbConfig.database ?? "reporting_db";
    const { database: _database, ...schemaConfig } = dbConfig;
    const connection = await mysql.createConnection({
        ...schemaConfig,
        multipleStatements: true,
    });
    await connection.query(`DROP DATABASE IF EXISTS \`${dbName}\``);
    await connection.end();
};
const isDirectRun = process.argv[1] &&
    path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
    const shouldReset = process.argv.includes("--reset") || process.argv.includes("-r");
    const runner = async () => {
        if (shouldReset) {
            await resetDatabase();
        }
        await runSeed();
    };
    runner().catch((error) => {
        console.error("Seed failed", error);
        process.exit(1);
    });
}
