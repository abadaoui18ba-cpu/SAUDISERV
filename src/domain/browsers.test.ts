import { describe, expect, it } from 'vitest';
import { appOfBrowser, googleRefusesBrowser } from './browsers';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36';

const INSIDE = {
  Instagram: `${IPHONE} Mobile/15E148 Instagram 390.0.0.28.85 (iPhone15,2; iOS 18_5; ar_SA; ar; scale=3.00; 1179x2556; 0)`,
  Facebook: `${IPHONE} Mobile/15E148 [FBAN/FBIOS;FBAV/480.0.0.33.108;FBBV/650000000;FBDV/iPhone15,2]`,
  TikTok: `${ANDROID} musical_ly_2023905030 BytedanceWebview/d8a21c6`,
  Snapchat: `${IPHONE} Version/18.5 Mobile/15E148 Safari/604.1 Snapchat/13.40.0.41 (like Safari/8621.2.5, panda)`,
  X: `${IPHONE} Mobile/15E148 Twitter for iPhone/10.80`,
};
const OWN = [
  `${IPHONE} Version/18.5 Mobile/15E148 Safari/604.1`,
  `${IPHONE} CriOS/140.0.0.0 Mobile/15E148 Safari/604.1`,
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
];

describe('the browser inside another app', () => {
  it('is known by its app', () => {
    for (const [app, userAgent] of Object.entries(INSIDE)) expect(appOfBrowser(userAgent)?.app, app).toBe(app);
    expect(appOfBrowser(INSIDE.TikTok)?.host).toBe('tiktok.com');
  });

  it('is where Google refuses to sign in, also when the app isn’t known', () => {
    for (const userAgent of [...Object.values(INSIDE), ANDROID]) expect(googleRefusesBrowser(userAgent), userAgent).toBe(true);
    expect(appOfBrowser(ANDROID)).toBeNull();
  });

  it('is not Safari, Chrome, or a browser that says nothing', () => {
    for (const userAgent of [...OWN, '', null, undefined]) {
      expect(appOfBrowser(userAgent), String(userAgent)).toBeNull();
      expect(googleRefusesBrowser(userAgent), String(userAgent)).toBe(false);
    }
  });
});
