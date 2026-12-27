import type { FormState } from '@/components/forms/state';

/** What sending for approval answers: the link, shown once, to copy when the message can't go; none when the shop sends the message itself. */
export interface SendState extends FormState {
  url?: string;
}

/** What approving on the customer screen answers: the design, created or saved on the way. */
export interface CounterState extends FormState {
  design?: { id: string; number: string; version: number };
}
