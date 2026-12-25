import 'server-only';
import { getLocale, getTranslations } from 'next-intl/server';
import type { FormState } from '@/components/forms/state';
import { orderNumber, STAGES, type Stage } from '@/domain/order';
import { isWorkStage, PROBLEM_NOTE_MAX, REWORK_REASON_MAX } from '@/domain/production';
import { formatMetres } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { FormReader } from './form';
import {
  advancePiece,
  assignStages,
  movePieceBack,
  reportProblem,
  sendBackForRework,
  takePiece,
  type ProductionActor,
  type ProductionRefusal,
  type ProductionResult,
} from './production';

const CHANGES = ['next', 'back', 'assign', 'take', 'rework', 'problem'] as const;
type Change = (typeof CHANGES)[number];

const isChange = (v: string): v is Change => (CHANGES as readonly string[]).includes(v);
const isStage = (v: string): v is Stage => (STAGES as readonly string[]).includes(v);

/**
 * One change on a piece from a production form (components/production/forms.tsx), answered with
 * a translated message for the screen's answer area. The fields name the piece, the change, and
 * the stage the page showed it at (for "assign", the stage whose worker is chosen); the services
 * check every rule and permission again.
 */
export async function changePiece(actor: ProductionActor, data: FormData): Promise<FormState> {
  const [t, to, tf, locale, f] = await Promise.all([getTranslations('production'), getTranslations('orders'), getTranslations('forms'), getLocale(), FormReader.from(data)]);
  const form = f.raw('form');
  const change = f.raw('do');
  const itemId = f.raw('itemId');
  const from = f.raw('from');
  if (!isChange(change) || !isStage(from)) return { status: 'error', message: t('answers.notFound') };
  const stage = (s: Stage) => to(`stages.${s}`);
  // A refused field says why beside it, and takes the focus (components/production/forms.tsx).
  const refused = (problems: Record<string, string>, values: Record<string, string>): FormState => ({ status: 'error', errors: problems, values: { form, ...values } });

  let result: ProductionResult;
  switch (change) {
    case 'next': {
      // The cutter's card says where the cloth came from; from the board nothing is said, and the plan of that moment counts.
      const cut = data.has('said') ? { said: f.raw('said'), roll: f.raw('roll'), metres: f.raw('metres') } : null;
      const moved = await advancePiece(actor, itemId, from, cut);
      if (!moved.ok && moved.reason === 'roll') {
        const { field, reason, leftCm = 0 } = moved.refusal;
        return refused({ [field]: t(`cloth.errors.${field}.${reason}`, { metres: formatMetres(leftCm, locale) }) }, { roll: f.raw('roll'), metres: f.raw('metres') });
      }
      result = moved;
      break;
    }
    case 'back':
      result = await movePieceBack(actor, itemId, from);
      break;
    case 'assign':
      if (!isWorkStage(from)) return { status: 'error', message: t('answers.moved') };
      result = await assignStages(actor, itemId, { [from]: f.raw('workerId') || null });
      break;
    case 'take':
      result = await takePiece(actor, itemId, from, f.raw('workerId'));
      break;
    case 'rework': {
      const reason = f.text('note', { required: true, max: REWORK_REASON_MAX });
      const target = f.raw('to');
      if (!isWorkStage(target)) f.errors.to = t('answers.invalidStage');
      if (!f.ok) return refused(f.errors, { note: f.raw('note'), to: target });
      result = await sendBackForRework(actor, itemId, target, reason ?? '');
      if (!result.ok && result.reason === 'invalid') return refused({ to: t('answers.invalidStage') }, { note: f.raw('note'), to: target });
      break;
    }
    case 'problem': {
      const note = f.text('note', { required: true, max: PROBLEM_NOTE_MAX });
      if (!f.ok) return refused(f.errors, { note: f.raw('note') });
      result = await reportProblem(actor, itemId, from, note ?? '');
      break;
    }
  }

  if (!result.ok) return { status: 'error', message: refusal(result.reason) };
  const number = isolate(orderNumber(result.number));
  const name = (w: { nameAr: string; nameEn: string | null }) => isolate(localName(locale, w.nameAr, w.nameEn));
  switch (change) {
    case 'next':
      if (result.stage === 'ready') return { status: 'success', message: t('answers.ready', { number }) };
      if (result.counted) return { status: 'success', message: t('answers.counted', { number, stage: stage(result.stage), count: result.counted }) };
      return { status: 'success', message: t('answers.next', { number, stage: stage(result.stage) }) };
    case 'back':
      return { status: 'success', message: t('answers.back', { number, stage: stage(result.stage) }) };
    case 'assign':
      if (result.worker === undefined) return { status: 'success', message: t('answers.saved') };
      return {
        status: 'success',
        message: result.worker ? t('answers.assigned', { worker: name(result.worker), stage: stage(from), number }) : t('answers.unassigned', { stage: stage(from), number }),
      };
    case 'take':
      return {
        status: 'success',
        message: !result.worker || result.worker.id === actor.staffId ? t('answers.takenSelf', { number }) : t('answers.taken', { number, worker: name(result.worker) }),
      };
    case 'rework':
      return { status: 'success', message: t('answers.rework', { number, stage: stage(result.stage) }) };
    case 'problem':
      return { status: 'success', message: t('answers.problem') };
  }

  function refusal(reason: ProductionRefusal): string {
    switch (reason) {
      case 'moved':
        return t('answers.moved');
      case 'unapproved':
        return t('answers.unapproved');
      case 'notFound':
        return t('answers.notFound');
      case 'invalid':
        return t('answers.invalid');
      case 'required':
        return tf('required');
      case 'tooLong':
        return tf('tooLong', { max: change === 'rework' ? REWORK_REASON_MAX : PROBLEM_NOTE_MAX });
      case 'notAllowed':
        return tf('notAllowed');
    }
  }
}
