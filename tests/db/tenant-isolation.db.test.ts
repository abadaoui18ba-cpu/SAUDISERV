/**
 * Brief, section 5: "A test proves that a user of shop A can never read or change shop B's data."
 * Shop A works through the app's scoped layer and, separately, through raw SQL as the app's
 * database role. Neither may see, change, delete or point at shop B's rows.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TenantScopeError, withTenant } from '@/server/tenant';
import { asAppRole, createShop, dropShops, tenantTables, type TestShop } from './helpers';

let a: TestShop;
let b: TestShop;

beforeAll(async () => {
  a = await createShop('A');
  b = await createShop('B');
});

afterAll(async () => {
  await dropShops([a.tenantId, b.tenantId]);
});

describe('scoped layer: shop A cannot read shop B', () => {
  it('lists only its own rows in every shop table', async () => {
    await withTenant(a.tenantId, async (tx) => {
      const lists = await Promise.all([
        tx.tenant.findMany(),
        tx.branch.findMany(),
        tx.staff.findMany(),
        tx.garmentType.findMany(),
        tx.addOn.findMany(),
        tx.messageTemplate.findMany(),
        tx.counter.findMany(),
        tx.auditLog.findMany(),
        tx.customer.findMany(),
        tx.customerProfile.findMany(),
        tx.measurementSet.findMany(),
        tx.accessLog.findMany(),
        tx.catalogChoice.findMany(),
        tx.design.findMany(),
        tx.designEvent.findMany(),
        tx.designApproval.findMany(),
        tx.designLink.findMany(),
        tx.order.findMany(),
        tx.orderItem.findMany(),
        tx.orderEvent.findMany(),
        tx.payment.findMany(),
        tx.fitting.findMany(),
        tx.cashClose.findMany(),
        tx.cashClosePayment.findMany(),
        tx.invoice.findMany(),
        tx.orderLink.findMany(),
        tx.outboundMessage.findMany(),
        tx.tenantModule.findMany(),
        tx.shopEvent.findMany(),
        tx.eventTake.findMany(),
        tx.einvUnit.findMany(),
        tx.einvInvoice.findMany(),
        tx.einvDocument.findMany(),
        tx.einvAnswer.findMany(),
      ]);
      expect(lists[0].map((t) => t.id)).toEqual([a.tenantId]);
      for (const rows of lists.slice(1)) {
        expect(rows.length).toBeGreaterThan(0);
        for (const row of rows) expect((row as { tenantId: string }).tenantId).toBe(a.tenantId);
      }
    });
  });

  it('cannot fetch shop B rows by id', async () => {
    await withTenant(a.tenantId, async (tx) => {
      expect(await tx.tenant.findUnique({ where: { id: b.tenantId } })).toBeNull();
      expect(await tx.branch.findUnique({ where: { id: b.branchId } })).toBeNull();
      expect(await tx.staff.findFirst({ where: { id: b.staffId } })).toBeNull();
      expect(await tx.garmentType.count({ where: { id: b.garmentId } })).toBe(0);
      expect(await tx.addOn.findUnique({ where: { id: b.addOnId } })).toBeNull();
      expect(await tx.messageTemplate.findUnique({ where: { id: b.templateId } })).toBeNull();
      expect(await tx.customer.findUnique({ where: { id: b.customerId } })).toBeNull();
      expect(await tx.customer.findFirst({ where: { mobile: '+966551234821', id: { not: a.customerId } } })).toBeNull();
      expect(await tx.customerProfile.findUnique({ where: { id: b.profileId } })).toBeNull();
      expect(await tx.measurementSet.findUnique({ where: { id: b.measurementSetId } })).toBeNull();
      expect(await tx.design.findUnique({ where: { id: b.designId } })).toBeNull();
      expect(await tx.designLink.findUnique({ where: { id: b.linkId } })).toBeNull();
      expect(await tx.order.findUnique({ where: { id: b.orderId } })).toBeNull();
      expect(await tx.orderItem.findUnique({ where: { id: b.orderItemId } })).toBeNull();
      expect(await tx.payment.findUnique({ where: { id: b.paymentId } })).toBeNull();
      expect(await tx.fitting.findUnique({ where: { id: b.fittingId } })).toBeNull();
      expect(await tx.cashClose.findUnique({ where: { id: b.cashCloseId } })).toBeNull();
      expect(await tx.cashClosePayment.findMany({ where: { paymentId: b.paymentId } })).toEqual([]);
      expect(await tx.invoice.findUnique({ where: { id: b.invoiceId } })).toBeNull();
      expect(await tx.orderLink.findUnique({ where: { id: b.orderLinkId } })).toBeNull();
      expect(await tx.outboundMessage.findUnique({ where: { id: b.messageId } })).toBeNull();
      // An explicit filter on the other shop does not widen the scope.
      expect(await tx.staff.findMany({ where: { tenantId: b.tenantId } })).toEqual([]);
    });
  });
});

describe('scoped layer: shop A cannot change shop B', () => {
  it('cannot update or delete shop B rows', async () => {
    await expect(
      withTenant(a.tenantId, (tx) => tx.branch.update({ where: { id: b.branchId }, data: { nameAr: 'مخترق' } })),
    ).rejects.toThrow();
    await expect(withTenant(a.tenantId, (tx) => tx.staff.delete({ where: { id: b.staffId } }))).rejects.toThrow();
    await expect(
      withTenant(a.tenantId, (tx) => tx.tenant.update({ where: { id: b.tenantId }, data: { nameAr: 'مخترق' } })),
    ).rejects.toThrow();

    const counts = await withTenant(a.tenantId, async (tx) => ({
      updated: (await tx.garmentType.updateMany({ where: { id: b.garmentId }, data: { basePrice: 1 } })).count,
      deleted: (await tx.addOn.deleteMany({ where: { id: b.addOnId } })).count,
      everything: (await tx.messageTemplate.updateMany({ data: { enabled: true } })).count,
    }));
    expect(counts).toEqual({ updated: 0, deleted: 0, everything: 1 });

    const bView = await withTenant(b.tenantId, async (tx) => ({
      branch: await tx.branch.findUniqueOrThrow({ where: { id: b.branchId } }),
      staff: await tx.staff.count(),
      garment: await tx.garmentType.findUniqueOrThrow({ where: { id: b.garmentId } }),
      addOns: await tx.addOn.count(),
      tenant: await tx.tenant.findUniqueOrThrow({ where: { id: b.tenantId } }),
    }));
    expect(bView.branch.nameAr).toBe('فرع B');
    expect(bView.staff).toBe(1);
    expect(bView.garment.basePrice).toBe(28_000);
    expect(bView.addOns).toBe(1);
    expect(bView.tenant.nameAr).toBe('محل B');
  });

  it('cannot create rows in shop B', async () => {
    await expect(
      withTenant(a.tenantId, (tx) =>
        tx.branch.create({ data: { tenantId: b.tenantId, nameAr: 'فرع دخيل', kind: 'showroom' } }),
      ),
    ).rejects.toThrow(TenantScopeError);
    await expect(
      withTenant(a.tenantId, (tx) =>
        tx.addOn.createMany({ data: [{ tenantId: b.tenantId, code: 'x', nameAr: 'دخيل', price: 1 }] }),
      ),
    ).rejects.toThrow(TenantScopeError);
  });

  it('cannot point its own rows at shop B rows', async () => {
    // Staff of shop A assigned to a branch of shop B: refused by the composite foreign key.
    await expect(
      withTenant(a.tenantId, (tx) => tx.staff.create({ data: { branchId: b.branchId, nameAr: 'دخيل', role: 'tailor' } })),
    ).rejects.toThrow();
    await expect(
      withTenant(a.tenantId, (tx) => tx.staff.update({ where: { id: a.staffId }, data: { branchId: b.branchId } })),
    ).rejects.toThrow();
    // Measurements of shop A for a profile of shop B, or a customer of A homed in a branch of B.
    await expect(
      withTenant(a.tenantId, (tx) =>
        tx.measurementSet.create({
          data: {
            profileId: b.profileId,
            takenById: a.staffId,
            source: 'body',
            ...{ length: 1480, shoulder: 470, sleeve: 620, chest: 1120, waist: 1040, hip: 1100, neck: 410, cuff: 240, hem: 620 },
          },
        }),
      ),
    ).rejects.toThrow();
    await expect(
      withTenant(a.tenantId, (tx) => tx.customer.update({ where: { id: a.customerId }, data: { homeBranchId: b.branchId } })),
    ).rejects.toThrow();
    // An order of shop A for a customer of shop B, a payment of A into B's order, a piece of A made from B's design.
    await expect(
      withTenant(a.tenantId, (tx) => tx.order.update({ where: { id: a.orderId }, data: { customerId: b.customerId, profileId: b.profileId } })),
    ).rejects.toThrow();
    await expect(
      withTenant(a.tenantId, (tx) =>
        tx.payment.create({ data: { orderId: b.orderId, branchId: a.branchId, kind: 'payment', method: 'cash', amount: 100, staffId: a.staffId } }),
      ),
    ).rejects.toThrow();
    await expect(
      withTenant(a.tenantId, (tx) => tx.orderItem.update({ where: { id: a.orderItemId }, data: { designId: b.designId } })),
    ).rejects.toThrow();
  });

  it('refuses to run outside a shop context', async () => {
    const { db } = await import('@/server/db');
    // The raw client is only used inside src/server; even so, row-level security shows it nothing.
    expect(await db().staff.findMany()).toEqual([]);
    await expect(withTenant('not-a-shop', async () => 1)).rejects.toThrow(TenantScopeError);
  });
});

describe('row-level security (the second guard) for the app role', () => {
  it('shows no shop rows at all without a shop context', async () => {
    const tables = await tenantTables();
    await asAppRole(async (client) => {
      for (const table of tables) {
        const res = await client.query(`SELECT count(*)::int AS n FROM ${client.escapeIdentifier(table)}`);
        expect(res.rows[0].n, table).toBe(0);
      }
      const tenants = await client.query('SELECT count(*)::int AS n FROM tenants');
      expect(tenants.rows[0].n).toBe(0);
    });
  });

  it('in shop A context, sees no shop B row in any table and cannot write one', async () => {
    const tables = await tenantTables();
    await asAppRole(async (client) => {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [a.tenantId]);
      for (const table of tables) {
        const t = client.escapeIdentifier(table);
        const other = await client.query(`SELECT count(*)::int AS n FROM ${t} WHERE tenant_id = $1`, [b.tenantId]);
        expect(other.rows[0].n, table).toBe(0);
        const own = await client.query(`SELECT count(*)::int AS n FROM ${t} WHERE tenant_id = $1`, [a.tenantId]);
        expect(own.rows[0].n, table).toBeGreaterThan(0);
      }
      const upd = await client.query('UPDATE branches SET name_ar = $1 WHERE id = $2', ['مخترق', b.branchId]);
      expect(upd.rowCount).toBe(0);
      const del = await client.query('DELETE FROM staff WHERE id = $1', [b.staffId]);
      expect(del.rowCount).toBe(0);
      await client.query('SAVEPOINT s');
      await expect(
        client.query(
          "INSERT INTO branches (id, tenant_id, name_ar, kind, updated_at) VALUES (gen_random_uuid(), $1, 'دخيل', 'showroom', now())",
          [b.tenantId],
        ),
      ).rejects.toThrow(/row-level security/);
      await client.query('ROLLBACK TO SAVEPOINT s');
      // Moving one's own row to the other shop is refused as well.
      await expect(client.query('UPDATE add_ons SET tenant_id = $1 WHERE id = $2', [b.tenantId, a.addOnId])).rejects.toThrow(
        /row-level security/,
      );
      await client.query('ROLLBACK');
    });
  });
});
