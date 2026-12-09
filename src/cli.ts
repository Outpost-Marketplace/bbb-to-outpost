#!/usr/bin/env node
// bbb-to-outpost: move your listings from BuiltByBit to Outpost.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Command } from 'commander';
import { BbbClient } from './bbb.js';
import { migrate } from './migrate.js';
import { OutpostClient } from './outpost.js';
import { DEFAULT_CATEGORY_MAP } from './transform.js';

try {
    process.loadEnvFile?.('.env');
} catch {
    /* no .env: use the real environment */
}

function need(name: string, hint: string): string {
    const v = process.env[name]?.trim();
    if (!v) {
        console.error(`Missing ${name}: ${hint}\nSet it in .env (copy .env.example) or in your environment.`);
        process.exit(2);
    }
    return v;
}

const program = new Command()
    .name('bbb-to-outpost')
    .description('Move your listings from BuiltByBit to Outpost. They arrive as drafts for you to check and submit.')
    .option('--dry-run', 'read BuiltByBit and show what would be imported, without changing anything on Outpost', false)
    .option('--only <ids>', 'comma-separated BuiltByBit resource ids to import')
    .option('--category-map <file>', 'JSON file of {"builtbybit category keyword": "outpost-subcategory-slug"}, checked before the defaults')
    .option('--default-category <slug>', 'Outpost subcategory for listings whose category can’t be mapped')
    .option('--no-profile', 'don’t import your avatar')
    .option('--report <file>', 'where to write the JSON report', '')
    .action(async (o: { dryRun: boolean; only?: string; categoryMap?: string; defaultCategory?: string; profile: boolean; report: string }) => {
        const gapMs = Math.max(500, Number(process.env.BBB_DELAY_SECONDS ?? '1.5') * 1000);

        const bbb = new BbbClient({
            apiUrl: process.env.BBB_API_URL ?? 'https://api.builtbybit.com',
            token: need('BBB_TOKEN', 'your BuiltByBit API key (BuiltByBit → Account → API).'),
            authScheme: process.env.BBB_AUTH_SCHEME ?? 'Token',
            gapMs,
        });

        // Check the Outpost key before reading anything, even on a dry run.
        const outpost = new OutpostClient({
            apiUrl: process.env.OUTPOST_API_URL ?? 'https://api.useoutpost.co.uk/v1',
            token: need('OUTPOST_TOKEN', 'an Outpost API key with the “Import your listings from BuiltByBit” permission (Outpost → Settings → Developer).'),
        });
        const me = await outpost.me();
        if (!me.creator) {
            console.error(`@${me.username} isn’t in creator mode on Outpost yet. Turn it on (Sell on Outpost), then run this again.`);
            process.exit(2);
        }
        if (!me.token.scopes.includes('creator:import')) {
            console.error('Your Outpost API key needs the “Import your listings from BuiltByBit” permission. Make a new key with it (Settings → Developer).');
            process.exit(2);
        }
        console.log(`Importing into @${me.username} on Outpost${o.dryRun ? ' (dry run: nothing is changed)' : ''}.`);

        // Only a check: if Outpost won't list its categories, carry on and let the import say no.
        let knownCategories = new Set<string>();
        try {
            const categories = await outpost.categories();
            knownCategories = new Set(categories.filter((c) => c.parent).map((c) => c.slug));
        } catch (e) {
            console.warn(`Couldn’t read Outpost’s categories, so they won’t be checked up front (${(e as Error).message}).`);
        }
        if (o.defaultCategory && knownCategories.size > 0 && !knownCategories.has(o.defaultCategory)) {
            console.error(`--default-category "${o.defaultCategory}" isn’t an Outpost subcategory. Some that are: ${[...knownCategories].slice(0, 8).join(', ')}…`);
            process.exit(2);
        }

        const extra = o.categoryMap ? (JSON.parse(readFileSync(o.categoryMap, 'utf8')) as Record<string, string>) : {};
        // Your own entries are checked first (first match wins), then the defaults.
        const own = Object.entries(extra).map(([k, v]) => [k.toLowerCase(), v] as const);
        const categoryMap = Object.fromEntries([...own, ...Object.entries(DEFAULT_CATEGORY_MAP).filter(([k]) => !(k in extra))]);

        const report = await migrate(bbb, o.dryRun ? null : outpost, me.username, {
            categoryMap,
            defaultCategory: o.defaultCategory,
            knownCategories: knownCategories.size > 0 ? knownCategories : undefined,
            only: o.only?.split(',').map((s) => s.trim()).filter(Boolean),
            dryRun: o.dryRun,
            skipProfile: !o.profile,
            log: (line) => console.log(line),
        });

        const file = o.report || join('reports', `${me.username}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, JSON.stringify(report, null, 2));

        const count = (k: string) => report.listings.filter((l) => l.outcome === k).length;
        console.log('');
        console.log(`Profile: ${report.profile.outcome}${report.profile.fields ? ` (${report.profile.fields.join(', ')})` : ''}`);
        for (const n of report.profile.notes) console.log(`  ! ${n}`);
        console.log(`Listings: ${count('created')} created, ${count('updated')} updated, ${count('skipped')} skipped, ${count('failed')} failed${o.dryRun ? `, ${count('dry-run')} checked (dry run)` : ''}`);
        for (const l of report.listings) for (const w of l.warnings) console.log(`  ! ${l.title}: ${w}`);
        for (const l of report.listings) if (l.error) console.log(`  ✗ ${l.title}: ${l.error}`);
        console.log('');
        for (const r of report.reminders) console.log(`→ ${r}`);
        console.log(`\nReport: ${file}`);

        process.exitCode = count('failed') > 0 ? 1 : 0;
    });

program.parseAsync().catch((e: Error) => {
    console.error(e.message);
    process.exit(1);
});
