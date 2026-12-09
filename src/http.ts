// Polite HTTP: one request at a time with a gap between them, honours 429
// Retry-After, and stops (never works around) bot-protection challenges.

export class ChallengeError extends Error {
    constructor(url: string) {
        super(
            `BuiltByBit answered ${url} with a bot-protection challenge (Cloudflare/CAPTCHA). ` +
                'The migrator does not get around these. Skip this step, or fill the gap by hand.',
        );
        this.name = 'ChallengeError';
    }
}

export class HttpError extends Error {
    constructor(
        public status: number,
        public url: string,
        public body: string,
    ) {
        super(`HTTP ${status} from ${url}${body ? `: ${body.slice(0, 300)}` : ''}`);
        this.name = 'HttpError';
    }
}

const USER_AGENT = 'bbb-to-outpost/1.0 (+https://github.com/Outpost-Marketplace/bbb-to-outpost)';

let last = 0;

export async function pause(ms: number): Promise<void> {
    await new Promise((r) => setTimeout(r, ms));
}

/** Waits so that calls through here are at least `gapMs` apart. */
async function throttle(gapMs: number): Promise<void> {
    const wait = last + gapMs - Date.now();
    if (wait > 0) await pause(wait);
    last = Date.now();
}

export function looksLikeChallenge(status: number, headers: Headers, body: string): boolean {
    if (headers.get('cf-mitigated') === 'challenge') return true;
    if (status !== 403 && status !== 503 && status !== 429) return false;
    return /cf-chl|challenge-platform|Just a moment\.\.\.|captcha/i.test(body);
}

export interface PoliteOptions {
    gapMs: number;
    headers?: Record<string, string>;
    method?: string;
    body?: string;
    retries?: number;
}

export async function politeFetch(url: string, opts: PoliteOptions): Promise<{ status: number; headers: Headers; text: string }> {
    const retries = opts.retries ?? 3;
    for (let attempt = 0; ; attempt++) {
        await throttle(opts.gapMs);
        const res = await fetch(url, {
            method: opts.method ?? 'GET',
            headers: { 'User-Agent': USER_AGENT, ...opts.headers },
            body: opts.body,
            redirect: 'follow',
        });
        const text = await res.text();

        if (looksLikeChallenge(res.status, res.headers, text)) throw new ChallengeError(url);

        if ((res.status === 429 || res.status >= 500) && attempt < retries) {
            const after = Number(res.headers.get('retry-after'));
            await pause(Number.isFinite(after) && after > 0 ? after * 1000 : 2 ** attempt * 2000);
            continue;
        }
        return { status: res.status, headers: res.headers, text };
    }
}
