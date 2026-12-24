import { fabricAmount } from './articles/fabric-amount';
import { fabricChoice } from './articles/fabric-choice';
import { messageTemplates } from './articles/message-templates';
import { opening } from './articles/opening';
import { pricing } from './articles/pricing';
import { software } from './articles/software';
import { styles } from './articles/styles';
import { eidSeason } from './articles/eid-season';
import { eInvoicing } from './articles/e-invoicing';
import { gulfThobes } from './articles/gulf-thobes';
import { measurements } from './articles/measurements';
import { vat } from './articles/vat';
import { workshop } from './articles/workshop';
import type { Article } from './types';

/** Every article of the knowledge center, newest first where their dates differ. */
export const ARTICLES: readonly Article[] = [software, opening, eidSeason, pricing, measurements, fabricAmount, styles, fabricChoice, workshop, messageTemplates, eInvoicing, vat, gulfThobes];

export const articleOf = (slug: string): Article | null => ARTICLES.find((a) => a.slug === slug) ?? null;
