/**
 * The browser inside another app: a link tapped in Instagram, TikTok, Snapchat or Facebook opens
 * there, not in Safari or Chrome. Google refuses to sign anyone in inside such a browser, and most
 * of these apps don't say where the visit came from, so the browser's own description does.
 */
const APPS: readonly { app: string; host: string; mark: RegExp }[] = [
  { app: 'Instagram', host: 'instagram.com', mark: /\bInstagram\b/ },
  { app: 'Facebook', host: 'facebook.com', mark: /\bFB(?:AN|AV|_IAB)\b|FBAN\/|FBAV\// },
  { app: 'TikTok', host: 'tiktok.com', mark: /musical_ly|BytedanceWebview|\bTikTok\b|\btrill_/i },
  { app: 'Snapchat', host: 'snapchat.com', mark: /\bSnapchat\b/ },
  { app: 'X', host: 'x.com', mark: /\bTwitter(?: for |Android|\/)/ },
  { app: 'LinkedIn', host: 'linkedin.com', mark: /\bLinkedInApp\b/ },
  { app: 'Pinterest', host: 'pinterest.com', mark: /\[Pinterest\// },
];

/** The app whose own browser this is, and its site; null for a browser of its own. */
export function appOfBrowser(userAgent: string | null | undefined): { app: string; host: string } | null {
  if (!userAgent) return null;
  const found = APPS.find((a) => a.mark.test(userAgent));
  return found ? { app: found.app, host: found.host } : null;
}

/** Whether Google refuses to sign in here: a known app's browser, or an Android app's web page ("; wv"). */
export function googleRefusesBrowser(userAgent: string | null | undefined): boolean {
  return !!userAgent && (appOfBrowser(userAgent) !== null || /;\s*wv\)/.test(userAgent));
}
