/**
 * What a form's server action answers. Messages are already translated on the server.
 * `values` echoes what was typed, so a refused form shows it again (also without JavaScript).
 */
export interface FormState {
  status: 'idle' | 'error' | 'success';
  /** Shown near the submit button. */
  message?: string;
  /** Per field name. */
  errors?: Partial<Record<string, string>>;
  values?: Record<string, string>;
  /** A way on from the message, e.g. to the customer who already has a number. */
  link?: { href: string; label: string };
  /** A private link shown once, to copy or to send on WhatsApp (a team invitation). */
  share?: { url: string; whatsapp: string };
  /** No answer came (useServerAction): the connection dropped, the server failed, or Khayt was updated since the page opened. */
  unanswered?: 'dropped' | 'failed' | 'updated';
}

/** The field that carries a send's key: the same one when the form is sent again for want of an answer (useServerAction). */
export const REQUEST_KEY = 'requestKey';

export const IDLE: FormState = { status: 'idle' };

export type FormAction = (state: FormState, formData: FormData) => Promise<FormState>;
