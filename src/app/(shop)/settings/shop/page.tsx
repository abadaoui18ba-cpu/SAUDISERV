import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { ActionForm, FormMessage } from "@/components/forms/ActionForm";
import { FileField, SubmitButton, TextField } from "@/components/forms/fields";
import { Card } from "@/components/ui/Card";
import { IMAGE_MIME, LOGO, logoVersion } from "@/domain/image";
import { NAME_MAX } from "@/domain/shop";
import { localName } from "@/i18n/text";
import { getShopProfile } from "@/server/shops";
import { requireSection } from "@/server/viewer";
import { logoAction, saveShopAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("setup.tabs"))("shop") };
}

/** The shop's names, the numbers printed on its tax invoices, and its logo. */
export default async function ShopPage() {
  const viewer = await requireSection("settings");
  const [t, locale, shop] = await Promise.all([
    getTranslations(),
    getLocale(),
    getShopProfile(viewer),
  ]);
  const mb = String(LOGO.maxBytes / (1024 * 1024));
  return (
    <>
      <Card title={t("setup.tabs.shop")}>
        {shop.isDemo ? (
          <p className="m-0 rounded-[10px] bg-surface-2 px-3 py-2">
            {t("shop.demo")}
          </p>
        ) : null}
        <ActionForm
          action={saveShopAction}
          className="grid gap-4 wide:grid-cols-2"
        >
          <TextField
            name="nameAr"
            label={t("shop.nameAr")}
            lang="ar"
            dir="rtl"
            maxLength={NAME_MAX}
            defaultValue={shop.nameAr}
          />
          <TextField
            name="nameEn"
            label={t("shop.nameEn")}
            lang="en"
            dir="ltr"
            maxLength={NAME_MAX}
            defaultValue={shop.nameEn}
            optional
          />
          <TextField
            name="crNumber"
            label={t("shop.cr")}
            inputMode="numeric"
            dir="ltr"
            maxLength={14}
            defaultValue={shop.crNumber}
            hint={t("shop.crHint")}
            optional
          />
          <TextField
            name="vatNumber"
            label={t("shop.vat")}
            inputMode="numeric"
            dir="ltr"
            maxLength={19}
            defaultValue={shop.vatNumber}
            hint={t("shop.vatHint")}
            optional
          />
          <div className="flex flex-col gap-3 wide:col-span-2">
            <FormMessage />
            <SubmitButton className="self-start">
              {t("forms.save")}
            </SubmitButton>
          </div>
        </ActionForm>
      </Card>

      <Card title={t("shop.logo")}>
        <ActionForm
          action={logoAction}
          className="flex flex-col items-start gap-4"
        >
          <div className="flex flex-wrap items-center gap-4">
            {shop.logoKey ? (
              // Served by the app (it checks who asks), so not through the image optimiser.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`/api/shop/logo?v=${logoVersion(shop.logoKey)}`}
                alt={t("shop.logoAlt", {
                  name: localName(locale, shop.nameAr, shop.nameEn),
                })}
                className="max-h-24 max-w-60 rounded-lg border border-line bg-white object-contain p-2"
              />
            ) : (
              <p className="m-0 text-muted">{t("shop.logoNone")}</p>
            )}
            {shop.logoKey ? (
              <SubmitButton name="intent" value="remove" variant="danger">
                {t("shop.logoRemove")}
              </SubmitButton>
            ) : null}
          </div>
          <FileField
            name="logo"
            label={t("shop.logoFile")}
            hint={t("shop.logoHint", { mb })}
            accept={Object.values(IMAGE_MIME).join(",")}
            maxBytes={LOGO.maxBytes}
            tooBig={t("shop.errors.logoTooBig", { mb })}
          />
          <FormMessage />
          <SubmitButton name="intent" value="upload">
            {t("shop.logoUpload")}
          </SubmitButton>
        </ActionForm>
      </Card>
    </>
  );
}
