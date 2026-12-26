'use client';

import { useCallback, useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from 'react';
import { acceptAction, advanceAskAction, askAction, bindAction, checkAction, languageAction, leaveAskAction } from '@/app/w/[token]/actions';
import { INPUT } from '@/components/forms/CellField';
import { buttonClass } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Icon, type IconName } from '@/components/ui/Icon';
import { riyadhTime } from '@/domain/calendar';
import type { WorkerLanguage } from '@/domain/modules/team/file';
import { LEAVE_KINDS } from '@/domain/modules/team/leave';
import { LANGUAGE_NAMES, said, type WorkerWords } from '@/domain/modules/team/words';
import type { CheckResult, Closed, WorkerPage, WorkerSlip } from '@/server/modules/team/phone';
import { hasLock, makeKey, signWith, whereNow, type Asked } from './passkeys';

const TAG: Record<WorkerLanguage, string> = { ar: 'ar-SA', en: 'en-GB', ur: 'ur-PK', bn: 'bn-BD', hi: 'hi-IN' };
/** A day or a month in the page's language, Gregorian and with Latin digits. */
const dayIn = (language: WorkerLanguage, day: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' }): string =>
  new Intl.DateTimeFormat(`${TAG[language]}-u-ca-gregory-nu-latn`, { ...options, timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
const ltr = (text: string): string => `\u2066${text}\u2069`;
const hourOf = (minutes: number): string => ltr(`${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`);

/** A challenge is good for five minutes: one that was asked for earlier than this is asked for again. */
const FRESH_MS = 4 * 60_000;

type Said = { good: boolean; text: string } | null;

/** The page on a worker's phone. Every word is in their language; the figures are Latin, as everywhere in Khayt. */
export function WorkerPhone({ token, page, words: w }: { token: string; page: WorkerPage | Closed; words: WorkerWords }) {
  if (page.state === 'stopped') {
    return (
      <main id="main" className="mx-auto flex max-w-[520px] flex-col gap-2 px-4 py-12">
        <h1 className="m-0 text-2xl font-bold">{w.stoppedTitle}</h1>
        <p className="m-0 text-base text-muted">{w.stoppedBody}</p>
      </main>
    );
  }
  return (
    <>
      <Head token={token} page={page} w={w} />
      <main id="main" className="mx-auto flex max-w-[520px] flex-col gap-4 px-4 py-5">
        {page.state === 'notice' ? <Notice token={token} w={w} /> : <Open token={token} page={page} w={w} />}
      </main>
    </>
  );
}

function Head({ token, page, w }: { token: string; page: WorkerPage; w: WorkerWords }) {
  const [pending, start] = useTransition();
  const shop = page.language === 'ar' ? page.shop.nameAr : (page.shop.nameEn ?? page.shop.nameAr), name = page.language === 'ar' ? page.nameAr : (page.nameEn ?? page.nameAr);
  return (
    <header className="k-dark border-b border-line bg-bg text-ink">
      <div className="mx-auto flex max-w-[520px] items-center gap-3 px-4 py-3">
        {page.shop.hasLogo ? (
          // eslint-disable-next-line @next/next/no-img-element -- the shop's logo, served by the link
          <img src={`/w/${token}/logo`} alt="" className="size-11 flex-none rounded-[10px] bg-white object-contain p-1" />
        ) : null}
        <div className="min-w-0 flex-1">
          <b dir="auto" className="block w-fit max-w-full truncate text-lg leading-tight font-semibold">{shop}</b>
          <small dir="auto" className="block w-fit max-w-full truncate text-[13px] text-muted">{name}</small>
        </div>
        <select
          aria-label={w.language} defaultValue={page.language} disabled={pending} onChange={(e) => { const next = e.currentTarget.value; start(async () => { await languageAction(token, next); }); }}
          className="min-h-11 max-w-[120px] cursor-pointer rounded-lg border border-line bg-surface px-2 text-base text-ink"
        >
          {Object.entries(LANGUAGE_NAMES).map(([key, label]) => <option key={key} value={key} lang={key}>{label}</option>)}
        </select>
      </div>
    </header>
  );
}

/** The first time: what the shop keeps about them, before it keeps anything. */
function Notice({ token, w }: { token: string; w: WorkerWords }) {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const lines: [IconName, string][] = [['fit', w.noticeTime], ['store', w.noticePlace], ['mobile', w.noticeFinger]];
  return (
    <Box>
      <h1 className="m-0 text-xl font-bold">{w.noticeTitle}</h1>
      <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
        {lines.map(([icon, text]) => <li key={icon} className="flex items-start gap-3 text-base"><Icon name={icon} size={20} className="mt-0.5 flex-none text-muted" />{text}</li>)}
      </ul>
      <Answer said={failed ? { good: false, text: w.failed } : null} />
      <button type="button" disabled={pending} onClick={() => start(async () => { setFailed(!(await acceptAction(token).catch(() => false))); })} className={buttonClass('primary', 'md', 'min-h-[52px]! w-full text-base')}>{w.understood}</button>
    </Box>
  );
}

function Open({ token, page, w }: { token: string; page: WorkerPage; w: WorkerWords }) {
  const money = (n: number) => `${ltr(new Intl.NumberFormat('en-US', { minimumFractionDigits: n % 100 ? 2 : 0 }).format(Math.abs(n) / 100))} ${w.riyal}`;
  return (
    <>
      <h1 className="sr-only">{w.checkIn}</h1>
      {page.attends ? <Attendance token={token} page={page} w={w} /> : null}
      {page.pieces || page.pay !== null ? (
        <dl className="m-0 grid grid-cols-2 gap-3">
          {page.pieces ? <Figure label={w.piecesToday} value={String(page.pieces.today)} sub={`${w.piecesMonth}: ${ltr(String(page.pieces.month))}`} /> : null}
          {page.pay !== null ? <Figure label={w.payMonth} value={money(page.pay)} wide={!page.pieces} /> : null}
        </dl>
      ) : null}
      <Box>
        <h2 className="m-0 text-base font-bold">{w.slips}</h2>
        {page.slips.length ? page.slips.map((s) => <Slip key={s.id} slip={s} language={page.language} w={w} money={money} />) : <p className="m-0 text-muted">{w.noSlips}</p>}
      </Box>
      <AskLeave token={token} page={page} w={w} />
      <AskAdvance token={token} page={page} w={w} money={money} />
      {page.asks.length ? (
        <Box>
          <h2 className="m-0 text-base font-bold">{w.asks}</h2>
          <ul className="m-0 flex list-none flex-col p-0">
            {page.asks.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 border-b border-line py-2 last:border-b-0">
                <span>{a.what === 'advance' ? `${w.askAdvance}: ${money(a.amount ?? 0)}` : `${kindOf(w, a.kind)}: ${dayIn(page.language, a.fromDay ?? page.today)} – ${dayIn(page.language, a.toDay ?? page.today)}`}</span>
                <Chip tone={a.state === 'agreed' ? 'good' : a.state === 'refused' ? 'bad' : 'late'}>{a.state === 'agreed' ? w.agreed : a.state === 'refused' ? w.refused : w.waiting}</Chip>
              </li>
            ))}
          </ul>
        </Box>
      ) : null}
      {page.papers.length ? (
        <Box>
          <h2 className="m-0 text-base font-bold">{w.papers}</h2>
          <ul className="m-0 flex list-none flex-col p-0">
            {page.papers.map((p) => (
              <li key={p.kind} className="flex items-center justify-between gap-3 border-b border-line py-2 last:border-b-0">
                <span>{w[p.kind === 'insurance' ? 'insurancePaper' : p.kind]}</span>
                <span className={p.ended ? 'font-semibold text-bad' : 'text-muted'}>{said(p.ended ? w.ended : w.ends, dayIn(page.language, p.endsOn, { day: 'numeric', month: 'long', year: 'numeric' }))}</span>
              </li>
            ))}
          </ul>
        </Box>
      ) : null}
    </>
  );
}

const kindOf = (w: WorkerWords, kind: string | null): string => (kind === 'annual' ? w.annual : kind === 'sick' ? w.sick : kind === 'unpaid' ? w.unpaidLeave : w.otherLeave);

/** In or out: the phone's lock says who, its place says where. */
function Attendance({ token, page, w }: { token: string; page: WorkerPage; w: WorkerWords }) {
  const [lock, setLock] = useState<boolean | null>(null);
  const [byPin, setByPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<Said>(null);
  const asked = useRef<{ what: Asked; at: number } | null>(null);
  const { record, clock: at } = page, inNow = at?.inNow ?? false, kind = inNow ? 'out' : 'in';

  useEffect(() => { void hasLock().then(setLock); }, []);

  // Asked for ahead: iPhones open the lock only straight after a press, not after a wait for the server.
  const prepare = useCallback(async () => {
    const what = await askAction(token).catch(() => null);
    asked.current = what && { what, at: Date.now() };
    return asked.current?.what ?? null;
  }, [token]);
  useEffect(() => {
    if (byPin || !lock) return;
    void prepare();
    const again = () => { if (document.visibilityState === 'visible' && (!asked.current || Date.now() - asked.current.at > FRESH_MS)) void prepare(); };
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, [prepare, lock, byPin, page.bound]);
  const ready = async (): Promise<Asked | null> => (asked.current && Date.now() - asked.current.at < FRESH_MS ? asked.current.what : prepare());

  const tie = async () => {
    setBusy(true);
    setAnswer(null);
    const what = await ready(), made = what && (await makeKey(what));
    asked.current = null;
    const done = made ? await bindAction(token, made).catch(() => false) : false;
    setAnswer(done ? { good: true, text: w.bound } : { good: false, text: w.noLock });
    if (!done) void prepare();
    setBusy(false);
  };

  const check = async (pin: string | null) => {
    setBusy(true);
    setAnswer(null);
    const place = whereNow();
    let proof: Parameters<typeof checkAction>[3] | null = pin === null ? null : { pin };
    if (pin === null) {
      const what = await ready(), signed = what && (await signWith(what));
      asked.current = null;
      proof = signed && { signed };
    }
    if (!proof) {
      setAnswer({ good: false, text: w.noLock });
    } else {
      const spot = await place;
      if (typeof spot === 'string') setAnswer({ good: false, text: spot === 'denied' ? w.denied : w.unsure });
      else setAnswer(await checkAction(token, kind, spot, proof).then((r) => answerOf(r, w), () => ({ good: false, text: w.failed })));
    }
    if (pin === null) void prepare();
    setBusy(false);
  };

  const now = at?.at ? `${inNow ? w.since : w.leftAt} ${ltr(riyadhTime(at.at))}` : null;
  const pinOnly = byPin || lock === false;
  return (
    <Box>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="m-0 text-base font-bold">{w.today}</h2>
        {page.hours && !page.hours.off ? <span className="text-muted">{page.hours.stretches.map((s) => `${hourOf(s.start)}–${hourOf(s.end)}`).join(' · ')}</span> : null}
      </div>
      <p className="m-0 text-xl leading-snug font-semibold">
        {inNow ? w.working : now ? null : record?.state === 'leave' ? w.onLeave : page.hours?.off ? w.dayOff : w.notYet}
        {now ? <span className={inNow ? 'block text-base font-normal text-muted' : ''}>{now}</span> : null}
      </p>
      <Answer said={answer} />
      {!page.placed ? (
        <p className="m-0 text-muted">{w.noPlace}</p>
      ) : page.bound && !byPin ? (
        <CheckButton kind={kind} w={w} busy={busy} hint={w.lockHint} onPress={() => void check(null)} />
      ) : lock === null ? (
        <div className="min-h-[120px]" />
      ) : !pinOnly ? (
        <div className="flex flex-col gap-3 rounded-[12px] bg-surface-2 p-4">
          <b>{w.bindTitle}</b>
          <p className="m-0 text-muted">{w.bindBody}</p>
          <button type="button" disabled={busy} onClick={() => void tie()} className={buttonClass('primary', 'md', 'min-h-[52px]! text-base')}>{w.bind}</button>
          {page.pin ? <button type="button" onClick={() => setByPin(true)} className="min-h-11 cursor-pointer border-0 bg-transparent text-muted underline underline-offset-4">{w.usePin}</button> : null}
        </div>
      ) : page.pin ? (
        <PinCheck kind={kind} w={w} busy={busy} onPress={(pin) => void check(pin)} />
      ) : (
        <p className="m-0 text-muted">{w.needLock}</p>
      )}
    </Box>
  );
}

function answerOf(r: CheckResult, w: WorkerWords): Said {
  if (r.ok) return { good: true, text: `${r.kind === 'in' ? w.savedIn : w.savedOut} · ${ltr(riyadhTime(r.at))}` };
  switch (r.reason) {
    case 'far': return { good: false, text: said(w.far, r.distance) };
    case 'unsure': return { good: false, text: w.unsure };
    case 'noPlace': return { good: false, text: w.noPlace };
    case 'already': return { good: false, text: w.already };
    case 'lock': return { good: false, text: w.noLock };
    case 'pin': return { good: false, text: r.pin.reason === 'wait' ? w.pinWait : r.pin.reason === 'invalid' || (r.pin.reason === 'wrong' && !r.pin.stopped) ? w.wrongPin : w.pinStopped };
    default: return { good: false, text: w.failed };
  }
}

function CheckButton({ kind, w, busy, hint, onPress, submit = false }: { kind: 'in' | 'out'; w: WorkerWords; busy: boolean; hint?: string; onPress?: () => void; submit?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-2 py-1">
      <button
        type={submit ? 'submit' : 'button'} disabled={busy} aria-busy={busy || undefined} onClick={onPress}
        className={`flex size-[168px] cursor-pointer flex-col items-center justify-center gap-2 rounded-full border-4 text-lg font-bold disabled:cursor-default disabled:opacity-60 ${kind === 'in' ? 'border-good bg-good-bg text-good' : 'border-late bg-late-bg text-late'}`}
      >
        <Icon name={kind === 'in' ? 'check' : 'exit'} size={34} className={kind === 'in' ? undefined : 'rtl:-scale-x-100'} />
        <span className="max-w-[130px] text-center leading-tight">{kind === 'in' ? w.checkIn : w.checkOut}</span>
      </button>
      {hint ? <small className="text-[13px] text-muted">{hint}</small> : null}
    </div>
  );
}

function PinCheck({ kind, w, busy, onPress }: { kind: 'in' | 'out'; w: WorkerWords; busy: boolean; onPress: (pin: string) => void }) {
  const send = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const pin = new FormData(e.currentTarget).get('pin');
    if (typeof pin === 'string' && pin.trim()) onPress(pin.trim());
    e.currentTarget.reset();
  };
  return (
    <form onSubmit={send} className="flex flex-col items-center gap-3">
      <label className="flex flex-col items-center gap-1 text-muted">
        {w.pinLabel}
        <input name="pin" type="password" inputMode="numeric" autoComplete="off" maxLength={6} dir="ltr" className={`${INPUT} min-h-[52px] max-w-[180px] text-center text-2xl! tracking-[.4em]`} />
      </label>
      <CheckButton kind={kind} w={w} busy={busy} submit />
    </form>
  );
}

function Slip({ slip: s, language, w, money }: { slip: WorkerSlip; language: WorkerLanguage; w: WorkerWords; money: (n: number) => string }) {
  return (
    <details className="border-b border-line pb-2 last:border-b-0 last:pb-0">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3">
        <span>{dayIn(language, `${s.month}-01`, { month: 'long', year: 'numeric' })}</span>
        <span className="flex items-center gap-2"><b>{money(s.net)}</b><Chip tone={s.paidOn ? 'good' : 'info'}>{s.paidOn ? w.paid : w.approved}</Chip></span>
      </summary>
      <dl className="m-0 flex flex-col">
        {s.lines.map((l) => (
          <div key={l.key} className="flex justify-between gap-4 border-t border-line py-1.5">
            <dt className="text-muted">{w[l.key]}{l.detail ? <> (<bdi>{l.detail}</bdi>)</> : null}</dt>
            <dd className={`m-0 whitespace-nowrap ${l.amount < 0 ? 'text-bad' : ''}`}>{l.amount < 0 ? '−' : ''}{money(l.amount)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 border-t border-line py-1.5 font-bold"><dt>{w.net}</dt><dd className="m-0">{money(s.net)}</dd></div>
      </dl>
    </details>
  );
}

function AskLeave({ token, page, w }: { token: string; page: WorkerPage; w: WorkerWords }) {
  const { answer, pending, send } = useAsk(w, w.badDates, (data) => leaveAskAction(token, { kind: String(data.get('kind') ?? ''), from: String(data.get('from') ?? ''), to: String(data.get('to') ?? '') }));
  return (
    <Fold title={w.askLeave} sub={page.leaveLeft === null ? null : said(w.leaveLeft, page.leaveLeft)}>
      <form onSubmit={send} className="flex flex-col gap-3">
        <Labelled label={w.kind}><select name="kind" className={`${INPUT} min-h-11 text-base`}>{LEAVE_KINDS.map((k) => <option key={k} value={k}>{kindOf(w, k)}</option>)}</select></Labelled>
        <div className="grid grid-cols-2 gap-3">
          <Labelled label={w.from}><input type="date" name="from" min={page.today} className={`${INPUT} min-h-11`} /></Labelled>
          <Labelled label={w.to}><input type="date" name="to" min={page.today} className={`${INPUT} min-h-11`} /></Labelled>
        </div>
        <Answer said={answer} />
        <button type="submit" disabled={pending} className={buttonClass('primary', 'md', 'min-h-12! text-base')}>{w.send}</button>
      </form>
    </Fold>
  );
}

function AskAdvance({ token, page, w, money }: { token: string; page: WorkerPage; w: WorkerWords; money: (n: number) => string }) {
  const { answer, pending, send } = useAsk(w, w.badAmount, (data) => advanceAskAction(token, String(data.get('amount') ?? '')));
  return (
    <Fold title={w.askAdvance} sub={page.advanceLeft > 0 ? `${w.advanceLeft}: ${money(page.advanceLeft)}` : null}>
      <form onSubmit={send} className="flex flex-col gap-3">
        <Labelled label={`${w.amount} (${w.riyal})`}><input name="amount" inputMode="decimal" dir="ltr" autoComplete="off" maxLength={10} className={`${INPUT} min-h-11`} /></Labelled>
        <Answer said={answer} />
        <button type="submit" disabled={pending} className={buttonClass('primary', 'md', 'min-h-12! text-base')}>{w.send}</button>
      </form>
    </Fold>
  );
}

/** A request to the owner: sent once, and what became of it said under the form. */
function useAsk(w: WorkerWords, wrong: string, ask: (data: FormData) => ReturnType<typeof leaveAskAction>) {
  const [answer, setAnswer] = useState<Said>(null);
  const [pending, setPending] = useState(false);
  const send = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setPending(true);
    setAnswer(null);
    void ask(new FormData(form)).then(
      (r) => {
        if (r.ok) form.reset();
        setAnswer(r.ok ? { good: true, text: w.sent } : { good: false, text: r.reason === 'hasOne' ? w.hasOne : r.reason === 'invalid' ? wrong : w.failed });
        setPending(false);
      },
      () => { setAnswer({ good: false, text: w.failed }); setPending(false); },
    );
  };
  return { answer, pending, send };
}

function Answer({ said: answer }: { said: Said }) {
  return <p role="status" className={`m-0 rounded-[10px] px-3.5 py-2.5 text-base font-semibold empty:hidden ${answer?.good ? 'bg-good-bg text-good' : 'bg-late-bg text-late'}`}>{answer?.text}</p>;
}

const Box = ({ children }: { children: ReactNode }) => <section className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">{children}</section>;

function Fold({ title, sub, children }: { title: string; sub: string | null; children: ReactNode }) {
  return (
    <details className="rounded-card border border-line bg-surface p-4">
      <summary className="flex min-h-8 cursor-pointer list-none items-center justify-between gap-3">
        <span><b>{title}</b>{sub ? <small className="block text-[13px] text-muted">{sub}</small> : null}</span>
        <Icon name="plus" size={18} className="flex-none text-muted" />
      </summary>
      <div className="pt-3">{children}</div>
    </details>
  );
}

const Labelled = ({ label, children }: { label: string; children: ReactNode }) => <label className="flex min-w-0 flex-col gap-1 text-[13px] text-muted">{label}{children}</label>;

function Figure({ label, value, sub, wide = false }: { label: string; value: string; sub?: string; wide?: boolean }) {
  return (
    <div className={`flex flex-col gap-0.5 rounded-card border border-line bg-surface p-4 ${wide ? 'col-span-2' : ''}`}>
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="m-0 text-2xl leading-tight font-semibold">{value}</dd>
      {sub ? <dd className="m-0 text-[13px] text-muted">{sub}</dd> : null}
    </div>
  );
}
