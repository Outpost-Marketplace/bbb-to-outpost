// BuiltByBit API v2 client (spec: github.com/BuiltByBit/api-openapi-spec).
// Only reads your own account and your own listings, with your own API key.

import { HttpError, politeFetch } from './http.js';

export interface BbbPrice {
    value?: number;
    currency?: string;
    formatted?: string;
}

export interface BbbRichText {
    html?: string;
    bbcode?: string;
}

export interface BbbCategory {
    category_id?: number;
    title?: string;
    /** e.g. https://builtbybit.com/resources/websites/tebex/templates-themes/ */
    category_url?: string;
}

export interface BbbResource {
    resource_id: number;
    title: string;
    summary?: string;
    url?: string;
    category_id?: number;
    cover_image_url?: string | null;
    carousel_image_urls?: string[];
    // "with" hints (capitalised in the spec)
    Description?: BbbRichText;
    Category?: BbbCategory;
    ListPrice?: BbbPrice;
    // Some responses carry flat price fields instead (seen in the spec's examples).
    price?: number;
    currency?: string;
}

export interface BbbMember {
    user_id: string | number;
    username: string;
    user_url?: string;
    avatar_url_large?: string;
    avatar_url_medium?: string;
}

interface Envelope<T> {
    result: 'success' | 'error';
    data?: T;
    error?: { code: string; message: string };
}

export interface BbbConfig {
    apiUrl: string;
    token: string;
    authScheme: string;
    gapMs: number;
}

export class BbbClient {
    constructor(private cfg: BbbConfig) {}

    private async get<T>(path: string, query: Record<string, string | number> = {}): Promise<T> {
        const url = new URL(path, this.cfg.apiUrl);
        for (const [k, v] of Object.entries(query)) url.searchParams.set(k, String(v));

        const res = await politeFetch(url.toString(), {
            gapMs: this.cfg.gapMs,
            headers: {
                Authorization: this.cfg.authScheme ? `${this.cfg.authScheme} ${this.cfg.token}` : this.cfg.token,
                Accept: 'application/json',
            },
        });
        let json: Envelope<T>;
        try {
            json = JSON.parse(res.text) as Envelope<T>;
        } catch {
            throw new HttpError(res.status, url.toString(), 'not JSON');
        }
        if (res.status >= 400 || json.result !== 'success' || json.data === undefined) {
            throw new HttpError(res.status, url.pathname, json.error ? `${json.error.code}: ${json.error.message}` : res.text);
        }
        return json.data;
    }

    async self(): Promise<BbbMember> {
        const data = await this.get<{ self: BbbMember }>('/v2/members/self');
        return data.self;
    }

    /** Every listing the token holder owns, with description, category and price. */
    async resources(): Promise<BbbResource[]> {
        const out: BbbResource[] = [];
        for (let page = 1; ; page++) {
            const data = await this.get<{ resources: BbbResource[]; stats?: { max_page?: number } }>('/v2/resources/creator/resources', {
                page,
                per_page: 100,
                with: 'Description,Category',
            });
            out.push(...data.resources);
            if (!data.stats?.max_page || page >= data.stats.max_page || data.resources.length === 0) break;
        }
        return out;
    }
}
