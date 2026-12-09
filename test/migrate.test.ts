import { describe, expect, it, vi } from 'vitest';
import type { BbbClient, BbbResource } from '../src/bbb.js';
import { migrate } from '../src/migrate.js';
import type { OutpostClient } from '../src/outpost.js';
import { DEFAULT_CATEGORY_MAP } from '../src/transform.js';

const resources: BbbResource[] = [
    { resource_id: 1, title: 'LandClaim', Category: { title: 'Minecraft Plugins' }, ListPrice: { value: 5, currency: 'USD' }, Description: { html: '<p>x</p>' } },
    { resource_id: 2, title: 'Mystery', Category: { title: 'Odds and ends' }, Description: { html: '<p>y</p>' } },
];

function fakes() {
    const bbb = {
        self: vi.fn().mockResolvedValue({ user_id: 7, username: 'northbyte', avatar_url_large: 'https://cdn.builtbybit.com/a.png' }),
        resources: vi.fn().mockResolvedValue(resources),
    } as unknown as BbbClient;
    const outpost = {
        profile: vi.fn().mockResolvedValue({ updated: [], url: 'https://useoutpost.co.uk/northbyte' }),
        listing: vi.fn().mockResolvedValue({ slug: 'landclaim', status: 'draft', created: true, skipped: false, edit_url: 'https://useoutpost.co.uk/creator/resources/landclaim/edit' }),
    } as unknown as OutpostClient;
    return { bbb, outpost };
}

const opts = { categoryMap: DEFAULT_CATEGORY_MAP, dryRun: false, skipProfile: false, log: () => {} };

describe('migrate', () => {
    it('imports the avatar and each mappable listing into your account, and reports the rest', async () => {
        const { bbb, outpost } = fakes();
        const report = await migrate(bbb, outpost, 'northbyte', opts);

        expect(outpost.profile).toHaveBeenCalledWith({ avatar_url: 'https://cdn.builtbybit.com/a.png' });
        expect(outpost.listing).toHaveBeenCalledTimes(1);
        expect(outpost.listing).toHaveBeenCalledWith('1', expect.objectContaining({ name: 'LandClaim', price_minor: 500, category: 'minecraft-plugins' }));
        expect(report.outpost_username).toBe('northbyte');
        expect(report.listings.map((l) => l.outcome)).toEqual(['created', 'failed']);
        expect(report.listings[1]?.error).toContain('Odds and ends');
    });

    it('never calls Outpost on a dry run', async () => {
        const { bbb, outpost } = fakes();
        const report = await migrate(bbb, null, 'northbyte', { ...opts, dryRun: true });

        expect(outpost.profile).not.toHaveBeenCalled();
        expect(outpost.listing).not.toHaveBeenCalled();
        expect(report.listings[0]).toMatchObject({ outcome: 'dry-run', payload: { category: 'minecraft-plugins' } });
    });

    it('can limit to some listings and use a fallback category', async () => {
        const { bbb, outpost } = fakes();
        const report = await migrate(bbb, outpost, 'northbyte', { ...opts, only: ['2'], defaultCategory: 'minecraft-other', skipProfile: true });

        expect(outpost.profile).not.toHaveBeenCalled();
        expect(report.listings).toHaveLength(1);
        expect(outpost.listing).toHaveBeenCalledWith('2', expect.objectContaining({ category: 'minecraft-other' }));
    });

    it('stops a listing mapped to a category Outpost doesn’t have', async () => {
        const { bbb, outpost } = fakes();
        const report = await migrate(bbb, outpost, 'northbyte', { ...opts, only: ['1'], knownCategories: new Set(['discord-bots']) });

        expect(outpost.listing).not.toHaveBeenCalled();
        expect(report.listings[0]).toMatchObject({ outcome: 'failed' });
        expect(report.listings[0]?.error).toContain('minecraft-plugins');
    });
});
