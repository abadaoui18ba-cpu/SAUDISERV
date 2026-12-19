'use client';

import { createContext, use } from 'react';

/** Where the customer screen opens: choosing, signing, or done (an approved design). */
export type ScreenStep = 'design' | 'sign' | 'done';

export interface StudioEditorState {
  /** Changes that aren't saved: the customer only ever sees a saved version on the link. */
  dirty: boolean;
  /** Opens the customer screen, at its choices or straight at the signature. */
  openScreen: (step: Exclude<ScreenStep, 'done'>) => void;
}

export const EditorContext = createContext<StudioEditorState>({ dirty: false, openScreen: () => undefined });

/** The studio's editor, for the forms and buttons shown inside it. */
export function useStudioEditor(): StudioEditorState {
  return use(EditorContext);
}
