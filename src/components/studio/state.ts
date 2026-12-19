import type { FormState } from '@/components/forms/state';

/** What sending for approval answers: the link, shown once, to copy when the message can't go. */
export interface SendState extends FormState {
  url?: string;
}
