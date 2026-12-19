import 'server-only';
import { db } from './db';

/** Whether the app reaches its database. Reads no shop data. */
export async function databaseReachable(): Promise<boolean> {
  try {
    await db().$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}
