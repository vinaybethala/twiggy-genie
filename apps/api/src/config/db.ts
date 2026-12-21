import { PrismaClient } from '@prisma/client';

let client: PrismaClient | null = null;

export function getPrisma(): PrismaClient {
  if (!client) {
    client = new PrismaClient({
      log: ['error', 'warn'],
    });
  }
  return client;
}

export async function disconnectPrisma(instance: PrismaClient | null = client): Promise<void> {
  if (instance) {
    await instance.$disconnect();
    if (instance === client) {
      client = null;
    }
  }
}
