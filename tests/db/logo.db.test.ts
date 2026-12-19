/**
 * The shop logo through the server services, against the real S3-compatible storage
 * (docker compose up -d storage): what is stored, what is refused, who may change it, and
 * that one shop never gets another's file.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { IMAGE_MIME } from '@/domain/image';
import { removeShopLogo, setShopLogo, shopLogoFile } from '@/server/shops';
import { getFile } from '@/server/storage';
import { saveStaff } from '@/server/team';
import { withTenant } from '@/server/tenant';
import { PermissionError } from '@/server/viewer';
import { testPeople } from './people';

const { newMobile, signIn, viewerOf, newShop, cleanup } = testPeople();
afterAll(cleanup);

const fixture = (name: string) => new Uint8Array(readFileSync(path.join(import.meta.dirname, '../fixtures/images', name)));
const png = fixture('logo-37x23.png');
const webp = fixture('logo-37x23-alpha.webp');

async function bytesOf(key: string): Promise<Uint8Array | null> {
  const file = await getFile(key);
  return file ? new Uint8Array(await new Response(file.body).arrayBuffer()) : null;
}

const logoKeyOf = (tenantId: string) =>
  withTenant(tenantId, async (tx) => (await tx.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { logoKey: true } })).logoKey);

async function ownerOfNewShop() {
  const account = await signIn(newMobile());
  const tenantId = await newShop(account);
  return { account, tenantId, viewer: await viewerOf(account, tenantId) };
}

describe('shop logo', () => {
  it('stores the image under the shop, and a new one replaces and deletes the old', async () => {
    const { tenantId, viewer } = await ownerOfNewShop();

    expect(await setShopLogo(viewer, png)).toEqual({ ok: true });
    const first = await logoKeyOf(tenantId);
    expect(first).toMatch(new RegExp(`^shops/${tenantId}/logo/[0-9a-f-]{36}\\.png$`));
    expect(await bytesOf(first ?? '')).toEqual(png);
    const served = await shopLogoFile(viewer);
    expect(served?.key).toBe(first);
    expect(served?.file.contentType).toBe(IMAGE_MIME.png);

    expect(await setShopLogo(viewer, webp)).toEqual({ ok: true });
    const second = await logoKeyOf(tenantId);
    expect(second).toMatch(/\.webp$/);
    expect(second).not.toBe(first);
    expect(await bytesOf(second ?? '')).toEqual(webp);
    expect(await getFile(first ?? '')).toBeNull();

    const log = await withTenant(tenantId, (tx) => tx.auditLog.findMany({ where: { action: 'shop.logo.changed' } }));
    expect(log).toHaveLength(2);
  });

  it('refuses what is not a usable image and keeps the logo it had', async () => {
    const { tenantId, viewer } = await ownerOfNewShop();
    await setShopLogo(viewer, png);
    const kept = await logoKeyOf(tenantId);

    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(await setShopLogo(viewer, svg)).toEqual({ ok: false, reason: 'notImage' });
    expect(await setShopLogo(viewer, new Uint8Array())).toEqual({ ok: false, reason: 'empty' });
    expect(await setShopLogo(viewer, fixture('wide-5000x16.png'))).toEqual({ ok: false, reason: 'dimensions' });
    expect(await logoKeyOf(tenantId)).toBe(kept);
  });

  it('can be taken off, which deletes the file', async () => {
    const { tenantId, viewer } = await ownerOfNewShop();
    await setShopLogo(viewer, png);
    const key = await logoKeyOf(tenantId);

    await removeShopLogo(viewer);
    expect(await logoKeyOf(tenantId)).toBeNull();
    expect(await getFile(key ?? '')).toBeNull();
    expect(await shopLogoFile(viewer)).toBeNull();
  });

  it('is changed by the owner only, and seen by the people of that shop only', async () => {
    const shopA = await ownerOfNewShop();
    const shopB = await ownerOfNewShop();
    await setShopLogo(shopA.viewer, png);

    // A front-desk person of shop A sees the logo but cannot change or remove it.
    const staffMobile = newMobile();
    const saved = await saveStaff(shopA.viewer, null, {
      nameAr: 'موظف الاستقبال',
      nameEn: null,
      mobile: staffMobile,
      role: 'reception',
      branchId: shopA.viewer.branchId,
      dailyCapacity: null,
      active: true,
    });
    if (!saved.ok) throw new Error(saved.reason);
    const staffAccount = await signIn(staffMobile);
    await withTenant(shopA.tenantId, (tx) => tx.staff.update({ where: { id: saved.id }, data: { userId: staffAccount.userId } }));
    const frontDesk = await viewerOf(staffAccount, shopA.tenantId);

    expect((await shopLogoFile(frontDesk))?.key).toBe(await logoKeyOf(shopA.tenantId));
    await expect(setShopLogo(frontDesk, webp)).rejects.toBeInstanceOf(PermissionError);
    await expect(removeShopLogo(frontDesk)).rejects.toBeInstanceOf(PermissionError);

    // Shop B has no logo, and asking as shop B never reaches shop A's file.
    expect(await shopLogoFile(shopB.viewer)).toBeNull();
    expect(await logoKeyOf(shopB.tenantId)).toBeNull();
  });
});
