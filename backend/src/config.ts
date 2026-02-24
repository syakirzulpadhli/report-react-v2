import dotenv from 'dotenv'

dotenv.config()

const normalizeEnv = (value?: string) => value?.trim().toLowerCase()
const envHints = [normalizeEnv(process.env.APP_ENV), normalizeEnv(process.env.NODE_ENV)].filter(
  (value): value is string => Boolean(value),
)
export const appEnv = envHints.includes('production') ? 'production' : 'development'
export const isProd = appEnv === 'production'

const pick = (...values: Array<string | undefined>) =>
  values.find((value) => value !== undefined && value.trim() !== '')

const pickAllowEmpty = (...values: Array<string | undefined>) =>
  values.find((value) => value !== undefined)

const pickByEnv = (devKey?: string, prodKey?: string) =>
  pick(isProd ? prodKey : devKey, devKey, prodKey)

const pickByEnvAllowEmpty = (devKey?: string, prodKey?: string) =>
  pickAllowEmpty(isProd ? prodKey : devKey, devKey, prodKey)

export const dbConfig = {
  host: pick(process.env.DB_HOST, pickByEnv(process.env.DB_HOST_DEV, process.env.DB_HOST_PROD)) ?? 'localhost',
  user: pick(process.env.DB_USER, pickByEnv(process.env.DB_USER_DEV, process.env.DB_USER_PROD)) ?? 'root',
  password:
    pickAllowEmpty(
      process.env.DB_PASSWORD,
      pickByEnvAllowEmpty(process.env.DB_PASSWORD_DEV, process.env.DB_PASSWORD_PROD),
    ) ?? '',
  database:
    pick(process.env.DB_NAME, pickByEnv(process.env.DB_NAME_DEV, process.env.DB_NAME_PROD)) ?? 'reporting_db',
  port: Number(
    pick(process.env.DB_PORT, pickByEnv(process.env.DB_PORT_DEV, process.env.DB_PORT_PROD)) ?? 3306,
  ),
}

export const corsOrigin = pick(
  process.env.CORS_ORIGIN,
  pickByEnv(process.env.CORS_ORIGIN_DEV, process.env.CORS_ORIGIN_PROD),
)

export const jwtSecret =
  pick(process.env.JWT_SECRET, pickByEnv(process.env.JWT_SECRET_DEV, process.env.JWT_SECRET_PROD)) ?? 'dev-secret'

export const jwtExpiresIn =
  pick(process.env.JWT_EXPIRES_IN, pickByEnv(process.env.JWT_EXPIRES_IN_DEV, process.env.JWT_EXPIRES_IN_PROD)) ?? '7d'
