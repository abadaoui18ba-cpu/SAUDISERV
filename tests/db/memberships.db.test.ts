/**
 * Before a shop is chosen, a signed-in person may see their own place in each shop, and an
 * invitation link's page the one place its token was made for, and nothing else (policies
 * staff_own_seat, staff_by_invite_token and tenants_of_member). Runs as the app role, which
 * cannot bypass them.
 */
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asAppRole, asOwner, createShop, dropShops, type TestShop } from './helpers';

let a: TestShop;
let b: TestShop;
let c: TestShop;
let invitedStaffId: string;
const userId = randomUUID();
const mobile = `+9665${String(randomInt(10_000_000, 99_999_999))}`;
const token = randomBytes(32).toString('base64url');
const tokenHash = createHash('sha256').update(token).digest('hex');

interface Context {
  tenantId?: string;
  userId?: string;
  /** The setting the sign-in by number once used for invitations: it opens nothing now. */
  mobile?: string;
  inviteTokenHash?: string;
}

/** Runs queries as the app role in one transaction with the given context, then rolls back. */
async function inContext<T>(ctx: Context, fn: (client: pg.Client) => Promise<T>): Promise<T> {
  return asAppRole(async (client) => {
    await client.query('BEGIN');
    try {
      if (ctx.tenantId) await client.query("SELECT set_config('app.tenant_id', $1, true)", [ctx.tenantId]);
      if (ctx.userId) await client.query("SELECT set_config('app.user_id', $1, true)", [ctx.userId]);
      if (ctx.mobile) await client.query("SELECT set_config('app.mobile', $1, true)", [ctx.mobile]);
      if (ctx.inviteTokenHash) await client.query("SELECT set_config('app.invite_token_hash', $1, true)", [ctx.inviteTokenHash]);
      return await fn(client);
    } finally {
      await client.query('ROLLBACK');
    }
  });
}

async function commitInShop(tenantId: string, sql: string, params: unknown[]): Promise<pg.QueryResult> {
  return asAppRole(async (client) => {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    const res = await client.query(sql, params);
    await client.query('COMMIT');
    return res;
  });
}

const ids = async (client: pg.Client, sql: string) => (await client.query<{ id: string }>(sql)).rows.map((r) => r.id).sort();

beforeAll(async () => {
  [a, b, c] = [await createShop('A'), await createShop('B'), await createShop('C')];
  await asAppRole((client) => client.query('INSERT INTO users (id, mobile, updated_at) VALUES ($1, $2, now())', [userId, mobile]));
  // Shop A: the person has joined. Shop B: a link made for a place with their number. Shop C: their number, no link.
  await commitInShop(a.tenantId, 'UPDATE staff SET user_id = $1 WHERE id = $2', [userId, a.staffId]);
  const invited = await commitInShop(
    b.tenantId,
    `INSERT INTO staff (id, branch_id, name_ar, role, mobile, invited_at, invite_token_hash, updated_at)
     VALUES (gen_random_uuid(), $1, 'موظف مدعو', 'reception', $2, now(), $3, now()) RETURNING id`,
    [b.branchId, mobile, tokenHash],
  );
  invitedStaffId = (invited.rows[0] as { id: string }).id;
  await commitInShop(
    c.tenantId,
    `INSERT INTO staff (id, branch_id, name_ar, role, mobile, updated_at) VALUES (gen_random_uuid(), $1, 'بلا دعوة', 'tailor', $2, now())`,
    [c.branchId, mobile],
  );
});

afterAll(async () => {
  await dropShops([a.tenantId, b.tenantId, c.tenantId]);
  await asOwner((client) => client.query('DELETE FROM users WHERE id = $1', [userId]));
});

describe('memberships before a shop is chosen', () => {
  it('shows a person their own place in each shop, and no other shop data', async () => {
    await inContext({ userId }, async (client) => {
      expect(await ids(client, 'SELECT id FROM staff')).toEqual([a.staffId]);
      expect(await ids(client, 'SELECT id FROM tenants')).toEqual([a.tenantId]);
      for (const table of ['branches', 'garment_types', 'add_ons', 'message_templates', 'counters', 'audit_logs']) {
        const { rows } = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`);
        expect(rows[0]?.n, table).toBe(0);
      }
    });
  });

  it('finds no invitation by number any more (decision 257)', async () => {
    await inContext({ userId, mobile }, async (client) => {
      expect(await ids(client, 'SELECT id FROM staff')).toEqual([a.staffId]);
      expect(await ids(client, 'SELECT id FROM tenants')).toEqual([a.tenantId]);
    });
  });

  it('shows a link’s token its one place and that shop, only while nobody joined and the person is active', async () => {
    await inContext({ inviteTokenHash: tokenHash }, async (client) => {
      expect(await ids(client, 'SELECT id FROM staff')).toEqual([invitedStaffId]);
      expect(await ids(client, 'SELECT id FROM tenants')).toEqual([b.tenantId]);
      const { rows } = await client.query<{ n: number }>('SELECT count(*)::int AS n FROM branches');
      expect(rows[0]?.n).toBe(0);
    });
    // Another token, or the token itself instead of its hash, finds nothing.
    for (const other of [createHash('sha256').update('another').digest('hex'), token]) {
      await inContext({ inviteTokenHash: other }, async (client) => {
        expect(await ids(client, 'SELECT id FROM staff')).toEqual([]);
        expect(await ids(client, 'SELECT id FROM tenants')).toEqual([]);
      });
    }
    for (const change of ['active = false', `user_id = '${userId}'`]) {
      await commitInShop(b.tenantId, `UPDATE staff SET ${change} WHERE id = $1`, [invitedStaffId]);
      try {
        await inContext({ inviteTokenHash: tokenHash }, async (client) => {
          expect(await ids(client, 'SELECT id FROM staff'), change).toEqual([]);
        });
      } finally {
        await commitInShop(b.tenantId, 'UPDATE staff SET active = true, user_id = NULL WHERE id = $1', [invitedStaffId]);
      }
    }
  });

  it('lets them change nothing without the shop’s own context', async () => {
    await inContext({ userId, mobile, inviteTokenHash: tokenHash }, async (client) => {
      const join = await client.query('UPDATE staff SET user_id = $1 WHERE id = $2', [userId, invitedStaffId]);
      expect(join.rowCount).toBe(0);
      const rename = await client.query("UPDATE staff SET name_ar = 'x' WHERE id = $1", [a.staffId]);
      expect(rename.rowCount).toBe(0);
      const shop = await client.query("UPDATE tenants SET name_ar = 'x' WHERE id = $1", [a.tenantId]);
      expect(shop.rowCount).toBe(0);
    });
  });

  it('shows nothing to someone else, or to nobody', async () => {
    await inContext({ userId: randomUUID(), mobile: '+966500000000' }, async (client) => {
      expect(await ids(client, 'SELECT id FROM staff')).toEqual([]);
      expect(await ids(client, 'SELECT id FROM tenants')).toEqual([]);
    });
    await inContext({}, async (client) => {
      expect(await ids(client, 'SELECT id FROM staff')).toEqual([]);
      expect(await ids(client, 'SELECT id FROM tenants')).toEqual([]);
    });
  });

  it('keeps a shop’s own context to that shop', async () => {
    await inContext({ tenantId: b.tenantId }, async (client) => {
      expect(await ids(client, 'SELECT id FROM tenants')).toEqual([b.tenantId]);
      const staff = await client.query<{ tenant_id: string }>('SELECT tenant_id FROM staff');
      expect(staff.rows.every((r) => r.tenant_id === b.tenantId)).toBe(true);
    });
  });
});
