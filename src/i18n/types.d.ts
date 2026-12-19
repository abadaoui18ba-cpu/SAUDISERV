import type messages from '../../messages/ar.json';
import type { Locale } from './config';

/** Message keys are checked at compile time against the Arabic file (the test keeps English in step). */
declare module 'next-intl' {
  interface AppConfig {
    Locale: Locale;
    Messages: typeof messages;
  }
}
