import { PrismaClient } from '@prisma/client'
import { PrismaLibSQL } from '@prisma/adapter-libsql'

// Выбор драйвера по окружению:
// - Turso (libSQL over HTTP) на серверлесс-платформах (Vercel и т.п.), если задан
//   TURSO_DATABASE_URL — локальный SQLite-файл там недоступен для записи;
// - локальный SQLite-файл в остальных случаях (dev, VM-деплой).
// Клиент создаётся лениво при первом обращении.

function createTursoClient(): PrismaClient {
  const url = process.env.TURSO_DATABASE_URL
  const authToken = process.env.TURSO_AUTH_TOKEN
  if (!url) throw new Error('TURSO_DATABASE_URL is not set')
  // adapter: @prisma/adapter-libsql закреплён на 6.11.1, клиент может быть новее —
  // типы @prisma/driver-adapter-utils дублируются и структурно несовместимы,
  // поэтому приводим через unknown. Конфиг { url, authToken } совместим.
  const adapter = new PrismaLibSQL({ url, authToken }) as unknown as never
  return new PrismaClient({ adapter, log: ['error'] } as never)
}

function createLocalClient(): PrismaClient {
  return new PrismaClient({
    log: process.env.NODE_ENV === 'production' ? ['error'] : ['error'],
  })
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

export const db =
  globalForPrisma.prisma ??
  (globalForPrisma.prisma = process.env.TURSO_DATABASE_URL
    ? createTursoClient()
    : createLocalClient())
