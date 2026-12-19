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
}

export const IDLE: FormState = { status: 'idle' };

export type FormAction = (state: FormState, formData: FormData) => Promise<FormState>;
