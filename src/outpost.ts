// Outpost's public API, as the token owner. The import endpoints need a token
// with the creator:import scope and only ever write to your own account.

import { HttpError } from './http.js';
import type { OutpostListing } from './transform.js';

export interface OutpostConfig {
    apiUrl: string;
    token: string;
}

export interface OutpostMe {
    username: string;
    creator: boolean;
    profile_url: string;
    token: { name: string; scopes: string[]; expires_at: string | null };
}

export interface OutpostCategory {
    slug: string;
    name: string;
    parent?: string | null;
}

export interface ImportedListing {
    slug: string;
    status: string;
    created: boolean;
    skipped: boolean;
    edit_url: string;
    images?: { cover: boolean | null; gallery: number };
}

export interface ProfilePayload {
    display_name?: string | null;
    bio?: string | null;
    website?: string | null;
    avatar_url?: string;
    banner_url?: string;
}

export class OutpostClient {
    constructor(private cfg: OutpostConfig) {}

    private async call<T>(method: 'GET' | 'PUT', path: string, body?: unknown): Promise<T> {
        const url = this.cfg.apiUrl.replace(/\/$/, '') + path;
        const res = await fetch(url, {
            method,
            headers: {
                Authorization: `Bearer ${this.cfg.token}`,
                Accept: 'application/json',
                ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
            },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        const text = await res.text();
        if (!res.ok) {
            let message = text;
            try {
                const j = JSON.parse(text) as { error?: { code?: string; message?: string }; message?: string; errors?: unknown };
                message = j.error?.message ?? j.message ?? text;
                if (j.errors) message += ' ' + JSON.stringify(j.errors);
            } catch {
                /* keep the raw text */
            }
            throw new HttpError(res.status, path, message);
        }
        return (JSON.parse(text) as { data: T }).data;
    }

    /** Who the token belongs to, and what it may do. */
    me(): Promise<OutpostMe> {
        return this.call('GET', '/me');
    }

    /** Every category, to check the ones listings are mapped to really exist. */
    categories(): Promise<OutpostCategory[]> {
        return this.call('GET', '/categories');
    }

    listing(externalId: string, listing: OutpostListing): Promise<ImportedListing> {
        return this.call('PUT', `/creator/import/resources/builtbybit/${encodeURIComponent(externalId)}`, listing);
    }

    profile(payload: ProfilePayload): Promise<{ updated: string[]; url: string }> {
        return this.call('PUT', '/creator/import/profile', payload);
    }
}
