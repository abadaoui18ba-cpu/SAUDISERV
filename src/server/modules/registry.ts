import 'server-only';
import type { SupplyUnit } from '@/domain/amounts';
import type { Day, Month } from '@/domain/calendar';
import type { DesignSpec } from '@/domain/catalog';
import type { LedgerEntry } from '@/domain/ledger';
import type { EventKind, ModuleName } from '@/domain/modules';
import type { Offer } from '@/domain/offer';
import type { TenantDb } from '../tenant';
import { port as books } from './books/port';
import { port as buy } from './buy/port';
import { port as einv } from './einv/port';
import { port as reach } from './reach/port';
import { port as retail } from './retail/port';
import { port as stock } from './stock/port';
import { port as team } from './team/port';

/** Something the base said happened, as a module gets it: the kind says which row `entityId` names (EVENT_KINDS). */
export interface TakenEvent {
  id: string;
  at: Date;
  kind: EventKind;
  entityId: string;
}

/** What a module says about the printed copy of an invoice or a credit note. */
export interface InvoicePaper {
  /** Where it stands with ZATCA */
  state: 'held' | 'waiting' | 'reported' | 'cleared' | 'refused';
  /** False: it isn't a legal invoice yet, and the customer doesn't get it */
  handOver: boolean;
  /** When the legal document was issued, where that isn't the invoice's own date: put right later, say; null leaves it */
  issuedAt: Date | null;
  /** In place of the base's QR code; null leaves it */
  qr: string | null;
  /** The seller's address and the company, where the legal document says them otherwise */
  sellerAddress: string | null;
  buyer: { name: string; vatNumber: string | null; address: string } | null;
}

/** A piece about to be ordered, as the stock needs to know it. */
export interface PieceToCut {
  garmentTypeId: string;
  /** The approved design's; null for a garment without one */
  design: Pick<DesignSpec, 'cloth' | 'colour' | 'pattern'> | null;
  /** The person's length, millimetres */
  lengthMm: number | null;
  /** A delivered piece put right or made again */
  rework: boolean;
}

/** The cloths that an order may be made from, for the order form. */
export interface ClothOffer {
  /** What one piece takes, centimetres */
  pieceCm: number;
  /** Those the design asks for first */
  cloths: {
    id: string;
    nameAr: string;
    nameEn: string | null;
    /** The design's own cloth, colour and weave */
    fits: boolean;
    /** Centimetres that no other order waits for, and the pieces they make: in all, and from one dye lot */
    freeCm: number;
    makes: number;
    inOneLot: number;
  }[];
  /** The one it is from unless someone says otherwise; null asks */
  first: string | null;
}

/** What the order form sends back: a cloth's id, "own" with what the customer brought, or "none". */
export interface ClothChoice {
  from: string;
  ownWhat: string;
  ownMetres: string;
}

export type ClothField = 'cloth' | 'ownWhat' | 'ownMetres';
export type ClothProblem = 'required' | 'invalid' | 'tooLong';
export type ClothRead = { ok: true; keep: (itemId: string) => Promise<void> } | { ok: false; problems: Partial<Record<ClothField, ClothProblem>> };

/** What the stock knows of an order's piece, for the order's page and the cutter's card. */
export interface PieceCloth {
  itemId: string;
  /**
   * ask: nobody said what it is made from; held: its cloth waits for it, short: not all of it;
   * cut: from these rolls; unsaid: it was cut, and nobody said from which roll; own: the customer's
   * cloth; none: none of the shop's
   */
  state: 'ask' | 'held' | 'short' | 'cut' | 'unsaid' | 'own' | 'none';
  cloth: { nameAr: string; nameEn: string | null } | null;
  /** Centimetres: what the whole order takes, or what was cut for it; null when the shop hasn't said what a piece takes */
  cm: number | null;
  /** Where from: planned while it waits, then what was cut */
  rolls: { number: number; lot: string | null; cm: number }[];
  /** Dye lots among them */
  lots: number;
  /** Pieces that no roll is left for */
  missing: number;
  own: { what: string; cm: number; backCm: number | null } | null;
  /** The rolls a cutter may name instead */
  others: { number: number; lot: string | null; cm: number; nameAr: string; nameEn: string | null }[];
  /** Sent back with "Done", so that what the cutter saw is what is recorded */
  said: string;
}

/** What a module wrote about a piece of a customer's order, as the copy of their data says it. */
export interface PieceKept {
  /** The shop's cloth it is made from, and the metres cut for it */
  cloth: string | null;
  cutMetres: number | null;
  /** The cloth they brought themselves, and what went back to them */
  ownCloth: { what: string; metres: number; broughtAt: string; givenBackMetres: number | null; givenBackAt: string | null } | null;
}

/** What the cutter's card sends with "Done". */
export interface CutterSays {
  said: string;
  /** Another roll than the one shown, and the metres cut from it; empty when it was as shown */
  roll: string;
  metres: string;
}

export type CutterRefusal = { ok: false; field: 'roll' | 'metres'; reason: 'required' | 'invalid' | 'short'; leftCm?: number };

/** A cloth or a supply of the shop's lists, or a size of a product. Quantities: centimetres of a cloth, thousandths of the others' unit. */
export interface StockGood {
  kind: 'cloth' | 'supply' | 'goods';
  id: string;
  nameAr: string;
  nameEn: string | null;
  /** The studio's cloth it is, for its colour; null for one that isn't, and for anything else */
  studio: Pick<DesignSpec, 'cloth' | 'colour' | 'pattern'> | null;
  /** What it is counted in; null for cloth */
  unit: SupplyUnit | null;
  active: boolean;
  /** What no order waits for; what orders wait for and nothing in the shop is left for; what the shop wants to have at least. A product's are those of the branches that know what they have */
  free: number;
  short: number;
  min: number | null;
  /** What a roll of the cloth usually holds */
  roll: number | null;
  /** Who the cloth is bought from, as somebody typed it in the stock */
  supplier: string | null;
}

/** Who moved goods, and when. */
export interface GoodsBy {
  staffId: string;
  at: Date;
}

export interface GoodsIn {
  /** `price`: what the roll cost, for its worth in the stock; null while nobody knows it */
  rolls: readonly { clothId: string; cm: number; lot: string | null; price: number | null }[];
  supplies: readonly { supplyId: string; quantity: number }[];
}

export interface GoodsOut {
  /** By their numbers */
  rolls: readonly number[];
  supplies: readonly { supplyId: string; quantity: number }[];
}

/** Products that a supplier brings to a branch, or that go back to it: how much of each size, in thousandths of its unit. */
export interface ShelfGoods<More = unknown> {
  branchId: string;
  /** The purchase order, as the history of the shelf says it: "PO-12" */
  ref: string;
  sizes: readonly ({ sizeId: string; quantity: number } & More)[];
}

/** What the products of a showroom or a branch cost in a month, for the accounts. */
export interface GoodsCost {
  branchId: string;
  /** Those that were sold, less what came back */
  cost: number;
  /** Those that a count didn't find, less what it did, and those written off */
  lost: number;
  /** The items sold whose cost nobody knows yet: it isn't in it */
  unpriced: string[];
}

/** A roll, as it is now. */
export interface RollNow {
  clothId: string;
  leftCm: number;
  /** Nothing of it was cut, counted differently or written off since it came */
  whole: boolean;
}

/** What is on its way of a cloth, a supply or a size of a product, with one purchase order. */
export interface GoodsComing {
  /** The purchase order's number */
  number: number;
  expectedOn: Day;
  /** Centimetres of a cloth, thousandths of the others' unit; null when the order doesn't say what a roll or a pack holds */
  quantity: number | null;
  /** The rolls, or what it is bought by */
  count: number;
}

/** The coming Eid, as the front desk needs to know it: after its last day, only the owner promises a day before it. */
export interface EidOrders {
  eid: Day;
  lastDay: Day;
}

/** What the marketing section knows of a customer, for their page. */
export interface CustomerReach {
  /** Their loyalty card, while the shop has one */
  card: { filled: number; every: number; earned: number } | null;
  /** The days they need thobes by, the soonest first */
  occasions: { id: string; kind: 'wedding' | 'graduation' | 'other'; day: Day; pieces: number }[];
}

/** An occasion as the copy of a customer's data says it. */
export interface OccasionKept {
  kind: string;
  day: Day;
  thobes: number;
  note: string | null;
  writtenAt: string;
  remindedAt: string | null;
}

/** Something of a module's that waits for the owner. */
export interface ModuleAlert {
  key: 'einvConnect' | 'einvRenew' | 'einvExpired' | 'einvNeeds' | 'stockStart' | 'stockShort' | 'stockLow' | 'stockSay' | 'buyLate' | 'buyDue' | 'buyBill' | 'buyNeed' | 'teamAsks' | 'teamPapers' | 'teamPay' | 'teamPlace' | 'booksStart' | 'booksAgain' | 'booksOwed' | 'booksVat' | 'reachEid' | 'reachSend' | 'reachOccasion' | 'retailStart' | 'retailLow' | 'retailUnder';
  count: number;
  href: string;
}

/** What a module offers Khayt, from its one public file, src/server/modules/<its name>/port.ts. */
export interface ModulePort {
  /**
   * Does the module's part about an event, in the transaction that notes it as taken: both are
   * saved, or neither, so an event counts once. It loads what it needs by the id, and writes in the
   * module's own tables only. If it throws, the worker tries the event again later.
   */
  take?: (tx: TenantDb, event: TakenEvent) => Promise<void>;
  /**
   * Kinds whose part is the same whichever event it is, such as reading what the base wrote since: catching up
   * takes all of them with one take(), told of the last.
   */
  atOnce?: readonly EventKind[];
  /** False while this Khayt isn't set up for it: it is then as if it weren't built. Without it, it always is. */
  ready?: () => boolean;
  /** False while the shop may not switch it off. Without it, it always may. */
  mayStop?: (tx: TenantDb) => Promise<boolean>;
  /**
   * Work of its own that the worker does outside a transaction, such as a call to another service:
   * queueWork() asks for it, by an id of the module's own. `again`: it isn't over, and the worker comes
   * back after that many seconds. It goes on when the module is switched off or the shop is locked.
   */
  work?: (tenantId: string, id: string) => Promise<{ again: number } | null>;
  /** Every hour, in every shop: takes what no event brought, and queues again the work whose job was lost. */
  sweep?: (tenantId: string) => Promise<void>;
  /** What the owner should look at, for the dashboard's suggestions (messages `dashboard.suggestions.modules`). */
  attention?: (tx: TenantDb, now: Date) => Promise<ModuleAlert[]>;
  /** What it says about the printed copies of these invoices, by their ids; one it doesn't know isn't there. */
  papers?: (tx: TenantDb, invoiceIds: readonly string[], now: Date) => Promise<Map<string, InvoicePaper>>;
  /** The cloths each of these pieces may be ordered in; null where it has nothing to ask. */
  clothOffers?: (tx: TenantDb, pieces: readonly PieceToCut[]) => Promise<(ClothOffer | null)[]>;
  /** Reads what was chosen for a piece about to be ordered: what is wrong with it, or keeps it once the order is there. Null when it asks nothing of this piece. */
  readCloth?: (tx: TenantDb, piece: PieceToCut, choice: ClothChoice) => Promise<ClothRead | null>;
  /** What it knows of these pieces, by their ids; one it has nothing to say about isn't there. */
  clothOf?: (tx: TenantDb, itemIds: readonly string[]) => Promise<Map<string, PieceCloth>>;
  /**
   * What it wrote about these pieces, for the copy of everything the shop keeps about a customer (PDPL).
   * Asked whether it is on or off, as `forget` is: what it holds stays either way.
   */
  keptAbout?: (tx: TenantDb, itemIds: readonly string[]) => Promise<Map<string, PieceKept>>;
  /** A customer is deleted for good, and the shop keeps these pieces without them: takes out what it wrote about the person. When it fails, nobody is deleted. */
  forget?: (tx: TenantDb, itemIds: readonly string[]) => Promise<void>;
  /** The cutter finished a piece: records the rolls. The caller holds the order. Only a roll the cutter named can be refused. */
  cutterDone?: (tx: TenantDb, itemId: string, says: CutterSays, staffId: string, now: Date) => Promise<{ ok: true } | CutterRefusal>;
  /** The cloths and supplies of the shop's lists, or its products by their sizes, and how much there is of each. */
  goods?: (tx: TenantDb) => Promise<StockGood[]>;
  /** Takes in what a supplier brought: the numbers of the rolls, in the order they were given. Null when one of the goods isn't there, or a supply would be more than can be. */
  takeIn?: (tx: TenantDb, goods: GoodsIn, by: GoodsBy) => Promise<number[] | null>;
  /**
   * Goods that leave again: given back to who sold them, or typed by mistake, and then only a whole roll. What each roll had left, by
   * its number; or which of them can't go: a roll that is finished, isn't there or isn't whole, a supply there is less of.
   */
  takeOut?: (tx: TenantDb, goods: GoodsOut, reason: 'returned' | 'mistake', by: GoodsBy) => Promise<{ ok: true; left: Map<number, number> } | { ok: false; roll: number | null; supplyId: string | null }>;
  /** What was written as given back to who sold it didn't go after all: it is there again, unless a count found it since. */
  putBack?: (tx: TenantDb, goods: { rolls: readonly { number: number; cm: number }[]; supplies: GoodsOut['supplies'] }, by: GoodsBy) => Promise<void>;
  /** These rolls as they are now, by their numbers. */
  rollsNow?: (tx: TenantDb, numbers: readonly number[]) => Promise<Map<number, RollNow>>;
  /** What these rolls cost was put right: those that still have the price from before get the new one. */
  priceRolls?: (tx: TenantDb, numbers: readonly number[], from: number | null, to: number | null) => Promise<void>;
  /** Puts on a shelf what a supplier brought: the ids of its movements, in the order they were given. `each`: what one piece or metre cost, null while nobody knows it. Null when one of them isn't there, or would be more than can be. */
  shelfIn?: (tx: TenantDb, goods: ShelfGoods<{ each: number | null }>, by: GoodsBy) => Promise<string[] | null>;
  /** Products that go back to who sold them leave the shelf; false when there are fewer of one. `came`: the movement that brought them, for what they cost. */
  shelfOut?: (tx: TenantDb, goods: ShelfGoods<{ came: string | null }>, by: GoodsBy) => Promise<boolean>;
  /** They didn't go back after all: they are there again, unless a count since `wentAt` found them. */
  shelfBack?: (tx: TenantDb, goods: ShelfGoods<{ came: string | null }> & { wentAt: Date }, by: GoodsBy) => Promise<void>;
  /** What these movements brought was typed by mistake: it leaves the shelf, and what it cost counts no more. False when some of it is sold. */
  shelfUndo?: (tx: TenantDb, moves: readonly string[], by: GoodsBy) => Promise<boolean>;
  /** What one of these cost was said after they came, or put right: by their movement. */
  priceShelf?: (tx: TenantDb, prices: readonly { move: string; each: number | null }[]) => Promise<void>;
  /** How many products a branch has something of, as it is written: with any, it isn't closed (decision 505). */
  stillAt?: (tx: TenantDb, branchId: string) => Promise<number>;
  /** What a customer kept of a sale that was taken back is written again as another (decision 494): of those since `from`, the day it was sold, the day it is written on now, and what it came to. */
  soldBefore?: (tx: TenantDb, from: Date) => Promise<{ sold: Day; written: Day; amount: number }[]>;
  /** What the products sold in each month cost, and what was lost of them, by the showroom or the branch. */
  goodsByMonth?: (tx: TenantDb) => Promise<Map<Month, GoodsCost[]>>;
  /** What is on its way, by the id of the cloth, the supply or the size of a product: the soonest first. No amounts. */
  onTheWay?: (tx: TenantDb) => Promise<Map<string, GoodsComing[]>>;
  /** The purchase order each of these rolls came with, by the roll's number. */
  cameWith?: (tx: TenantDb, rolls: readonly number[]) => Promise<Map<number, { number: number; supplierAr: string; supplierEn: string | null }>>;
  /** Whether this worker came in today, for the workshop's tablet; null when nobody follows their attendance. */
  clockOf?: (tx: TenantDb, staffId: string, now: Date) => Promise<{ inNow: boolean; at: Date | null } | null>;
  /** The base switched somebody of the team off, or on again. Told whether the module is on or off: a file that says they are still here would go on being paid. */
  personChanged?: (tx: TenantDb, staffId: string, active: boolean, actorId: string, now: Date) => Promise<void>;
  /** The worker, whose PIN the tablet just checked, came in or goes out. */
  clock?: (tx: TenantDb, staffId: string, kind: 'in' | 'out', now: Date) => Promise<boolean>;
  /**
   * What the paper that an event names means in the shop's accounts: its lines add up to nothing; null once it was
   * taken out, or when it means nothing there. Asked whether the module is on or off: money that moved, moved.
   */
  entryOf?: (tx: TenantDb, kind: EventKind, id: string) => Promise<LedgerEntry | null>;
  /** What the cloth cut in each month cost, and the centimetres of rolls without a price. */
  usedByMonth?: (tx: TenantDb) => Promise<Map<Month, { cost: number; unpricedCm: number }>>;
  /** What the cloth cut for each of these pieces cost; one that nothing was cut for isn't there. */
  costOf?: (tx: TenantDb, itemIds: readonly string[]) => Promise<Map<string, { cost: number; unpricedCm: number }>>;
  /** The offers that hold for an order of this customer's person now, for the order form. `hold`: the order is being taken, and nobody else takes the same gift meanwhile. */
  offersFor?: (tx: TenantDb, order: { customerId: string; profileId: string }, now: Date, hold?: boolean) => Promise<Offer[]>;
  /** The order took one of them: so many of its pieces, and what that took off. */
  tookOffer?: (tx: TenantDb, taken: { offerId: string; orderId: string; pieces: number; amount: number }, now: Date) => Promise<void>;
  /** The coming Eid's last day for orders, once the owner chose it. */
  eidOrders?: (tx: TenantDb, today: Day) => Promise<EidOrders | null>;
  /** What it knows of a customer, for their page. */
  ofCustomer?: (tx: TenantDb, customerId: string, now: Date) => Promise<CustomerReach>;
  /** The occasions written about a customer, for the copy of their data; asked whether the module is on or off, as `keptAbout` is. They go with the customer. */
  occasionsOf?: (tx: TenantDb, customerId: string) => Promise<OccasionKept[]>;
  /** What a metre of each cloth cost the last time; those with a price. */
  metrePrices?: (tx: TenantDb) => Promise<{ id: string; nameAr: string; nameEn: string | null; metre: number }[]>;
  /** The wages of this month so far, and of each one before it that nobody agreed to: in all, and the part that grows with the work. */
  wagesSoFar?: (tx: TenantDb, now: Date) => Promise<{ month: Month; wages: number; pieces: number }[]>;
  /** What was paid by the piece for each of these pieces of orders. */
  workOf?: (tx: TenantDb, itemIds: readonly string[]) => Promise<Map<string, number>>;
  /** The part of a month's agreed pay that grows with the work. */
  piecePay?: (tx: TenantDb, month: Month) => Promise<number>;
  /** Wages agreed to and not paid; what the insurance is due for the months agreed to, the latest first; and what the months that wait, and the one to come, come to with theirs. */
  payAhead?: (tx: TenantDb, now: Date) => Promise<{ agreed: number; insurance: { month: Month; amount: number }[]; months: { month: Month; net: number; insurance: number }[] }>;
  /** What the shop owes its suppliers, how many invoices are late, and each one still to pay as it falls due. */
  owing?: (tx: TenantDb, now: Date) => Promise<{ owed: number; late: number; bills: { id: string; nameAr: string; nameEn: string | null; number: string | null; dueOn: Day; amount: number }[] }>;
  /** The names of its rows that the activity log points at, by their ids, as they are now. Asked whether it is on or off: what was done stays in the log. */
  namesOf?: (tx: TenantDb, ids: readonly string[]) => Promise<Map<string, { nameAr: string; nameEn: string | null }>>;
}

export type Ports = Partial<Record<ModuleName, ModulePort>>;

/**
 * The modules built so far. One that isn't here doesn't exist for a shop: nothing shows it, nobody
 * can switch it on and its pages answer "not found".
 */
export const PORTS: Ports = { einv, retail, stock, buy, books, team, reach };
