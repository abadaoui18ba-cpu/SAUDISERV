import { eidSeason } from './articles/eid-season';
import { eInvoicing } from './articles/e-invoicing';
import { gulfThobes } from './articles/gulf-thobes';
import { measurements } from './articles/measurements';
import { vat } from './articles/vat';
import { workshop } from './articles/workshop';
import type { Article } from './types';

/** Every article of the knowledge center, newest first where their dates differ. */
export const ARTICLES: readonly Article[] = [eidSeason, measurements, workshop, eInvoicing, vat, gulfThobes];

export const articleOf = (slug: string): Article | null => ARTICLES.find((a) => a.slug === slug) ?? null;
