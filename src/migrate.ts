// End to end: read your BuiltByBit account through its API, then push your
// avatar and every listing to your Outpost account as drafts.

import { BbbClient, type BbbResource } from './bbb.js';
import { OutpostClient, type ProfilePayload } from './outpost.js';
import { toListing, type OutpostListing } from './transform.js';

export interface MigrateOptions {
    categoryMap: Record<string, string>;
    defaultCategory?: string;
    /** Subcategory slugs that exist on Outpost. Listings mapped elsewhere fail with a clear message. */
    knownCategories?: Set<string>;
    only?: string[];
    dryRun: boolean;
    skipProfile: boolean;
    log: (line: string) => void;
}

export interface ListingReport {
    bbb_id: string;
    title: string;
    outcome: 'created' | 'updated' | 'skipped' | 'failed' | 'dry-run';
    edit_url?: string;
    warnings: string[];
    error?: string;
    payload?: OutpostListing;
}

export interface Report {
    bbb_username: string;
    outpost_username: string | null;
    dry_run: boolean;
    profile: { outcome: 'updated' | 'skipped' | 'failed' | 'dry-run'; fields?: string[]; error?: string; notes: string[] };
    listings: ListingReport[];
    reminders: string[];
}

export async function migrate(bbb: BbbClient, outpost: OutpostClient | null, outpostUsername: string | null, opts: MigrateOptions): Promise<Report> {
    const log = opts.log;

    log('Reading your BuiltByBit account…');
    const me = await bbb.self();
    log(`  ${me.username} (#${me.user_id})`);

    const report: Report = {
        bbb_username: me.username,
        outpost_username: outpostUsername,
        dry_run: opts.dryRun,
        profile: { outcome: 'skipped', notes: [] },
        listings: [],
        reminders: [
            'Files are not moved: upload each listing’s current version on Outpost (Creator → Resources → the listing → Files).',
            'Listings arrive as drafts. Check each one, then submit it for review.',
            'Your bio and banner aren’t in BuiltByBit’s API, so add them on Outpost yourself (Settings → Profile).',
            'When you’re done, revoke both API keys (BuiltByBit → Account → API, and Outpost → Settings → Developer).',
        ],
    };

    // Profile: only the avatar is in BuiltByBit's API.
    if (!opts.skipProfile) {
        const profile: ProfilePayload = {};
        if (me.avatar_url_large) profile.avatar_url = me.avatar_url_large;

        if (Object.keys(profile).length === 0) {
            report.profile.notes.push('Nothing to import for the profile.');
        } else if (opts.dryRun || outpost === null) {
            report.profile = { ...report.profile, outcome: 'dry-run', fields: Object.keys(profile) };
        } else {
            try {
                const res = await outpost.profile(profile);
                report.profile = { ...report.profile, outcome: 'updated', fields: [...res.updated, ...Object.keys(profile).filter((k) => k.endsWith('_url'))] };
            } catch (e) {
                report.profile = { ...report.profile, outcome: 'failed', error: (e as Error).message };
            }
        }
    }

    log('Reading your listings from the BuiltByBit API…');
    let resources: BbbResource[] = await bbb.resources();
    if (opts.only?.length) resources = resources.filter((r) => opts.only!.includes(String(r.resource_id)));
    log(`  ${resources.length} listing(s)`);

    for (const r of resources) {
        const id = String(r.resource_id);
        log(`• ${r.title} (#${id})`);

        const t = toListing(r, { categoryMap: opts.categoryMap, defaultCategory: opts.defaultCategory });
        const warnings = [...t.warnings];
        if (!t.listing) {
            report.listings.push({ bbb_id: id, title: r.title, outcome: 'failed', warnings, error: t.error });
            log(`  ✗ ${t.error}`);
            continue;
        }
        if (opts.knownCategories && !opts.knownCategories.has(t.listing.category)) {
            const error = `"${t.listing.category}" isn’t an Outpost category. Fix it in your --category-map file, or pass --default-category.`;
            report.listings.push({ bbb_id: id, title: r.title, outcome: 'failed', warnings, error });
            log(`  ✗ ${error}`);
            continue;
        }

        if (opts.dryRun || outpost === null) {
            report.listings.push({ bbb_id: id, title: r.title, outcome: 'dry-run', warnings, payload: t.listing });
            log(`  → ${t.listing.category}, $${(t.listing.price_minor / 100).toFixed(2)}`);
            continue;
        }

        try {
            const res = await outpost.listing(id, t.listing);
            const outcome = res.skipped ? 'skipped' : res.created ? 'created' : 'updated';
            if (res.skipped) warnings.push(`Already ${res.status} on Outpost, so it was left alone.`);
            if (res.images && t.listing.cover_url && res.images.cover === false) warnings.push('Cover image could not be fetched.');
            report.listings.push({ bbb_id: id, title: r.title, outcome, edit_url: res.edit_url, warnings });
            log(`  ✓ ${outcome}: ${res.edit_url}`);
        } catch (e) {
            report.listings.push({ bbb_id: id, title: r.title, outcome: 'failed', warnings, error: (e as Error).message });
            log(`  ✗ ${(e as Error).message}`);
        }
    }

    return report;
}
