import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORY_MAP, htmlToMarkdown, mapCategory, toListing } from '../src/transform.js';
import type { BbbResource } from '../src/bbb.js';

const base: BbbResource = {
    resource_id: 123,
    title: 'LandClaim',
    summary: 'Claims for survival servers',
    url: 'https://builtbybit.com/resources/landclaim.123/',
    cover_image_url: 'https://cdn.builtbybit.com/cover.png',
    carousel_image_urls: ['https://cdn.builtbybit.com/1.png'],
    Description: { html: '<h2>Features</h2><ul><li>Claims</li><li><b>Trust</b> lists</li></ul>' },
    Category: { title: 'Minecraft Plugins' },
    ListPrice: { value: 12.99, currency: 'USD' },
};

describe('mapCategory', () => {
    it('matches keywords, most specific first', () => {
        expect(mapCategory('Discord Bots', DEFAULT_CATEGORY_MAP)).toBe('discord-bots');
        expect(mapCategory('Roblox Maps', DEFAULT_CATEGORY_MAP)).toBe('roblox-maps');
        expect(mapCategory('Hytale Plugins', DEFAULT_CATEGORY_MAP)).toBe('hytale-plugins');
        expect(mapCategory('Minecraft Plugins', DEFAULT_CATEGORY_MAP)).toBe('minecraft-plugins');
        expect(mapCategory('Minecraft Maps', DEFAULT_CATEGORY_MAP)).toBe('minecraft-builds');
        expect(mapCategory('Minecraft Graphics', DEFAULT_CATEGORY_MAP)).toBe('minecraft-graphics');
        expect(mapCategory('3D Models', DEFAULT_CATEGORY_MAP)).toBe('3d-props');
        expect(mapCategory('Odds and ends', DEFAULT_CATEGORY_MAP)).toBeUndefined();
        expect(mapCategory(undefined, DEFAULT_CATEGORY_MAP)).toBeUndefined();
    });
});

describe('toListing', () => {
    it('builds the Outpost payload', () => {
        const { listing, warnings } = toListing(base, { categoryMap: DEFAULT_CATEGORY_MAP });
        expect(warnings).toEqual([]);
        expect(listing).toMatchObject({
            name: 'LandClaim',
            tagline: 'Claims for survival servers',
            category: 'minecraft-plugins',
            price_minor: 1299,
            external_url: 'https://builtbybit.com/resources/landclaim.123/',
            cover_url: 'https://cdn.builtbybit.com/cover.png',
            gallery_urls: ['https://cdn.builtbybit.com/1.png'],
        });
        expect(listing?.description).toBe('## Features\n\n-   Claims\n-   **Trust** lists');
    });

    it('fails clearly when the category can’t be mapped, unless there is a default', () => {
        const r = { ...base, Category: { title: 'Odds and ends' } };
        expect(toListing(r, { categoryMap: DEFAULT_CATEGORY_MAP }).error).toContain('Odds and ends');
        expect(toListing(r, { categoryMap: DEFAULT_CATEGORY_MAP, defaultCategory: 'minecraft-other' }).listing?.category).toBe('minecraft-other');
    });

    it('warns about non-USD prices, long names and big galleries', () => {
        const r = { ...base, title: 'x'.repeat(70), ListPrice: { value: 10, currency: 'eur' }, carousel_image_urls: Array.from({ length: 12 }, (_, i) => `https://cdn.builtbybit.com/${i}.png`) };
        const { listing, warnings } = toListing(r, { categoryMap: DEFAULT_CATEGORY_MAP });
        expect(listing?.name).toHaveLength(60);
        expect(listing?.gallery_urls).toHaveLength(10);
        expect(warnings.join(' ')).toMatch(/EUR.*60 characters.*10 of 12/s);
    });

    it('handles free listings and flat price fields', () => {
        expect(toListing({ ...base, ListPrice: undefined }, { categoryMap: DEFAULT_CATEGORY_MAP }).listing?.price_minor).toBe(0);
        expect(toListing({ ...base, ListPrice: undefined, price: 4.5, currency: 'USD' }, { categoryMap: DEFAULT_CATEGORY_MAP }).listing?.price_minor).toBe(450);
    });
});

describe('htmlToMarkdown', () => {
    it('drops scripts and empties', () => {
        expect(htmlToMarkdown('<p>Hi</p><script>alert(1)</script>')).toBe('Hi');
        expect(htmlToMarkdown('   ')).toBeNull();
    });
});

describe('BuiltByBit quirks', () => {
    it('turns card thumbnails into full-size https images', async () => {
        const { fullImage } = await import('../src/transform.js');
        expect(fullImage('http://builtbybit.com/attachments/alure-jpg.913677/?preset=cardr2')).toBe('https://builtbybit.com/attachments/alure-jpg.913677/');
        expect(fullImage(null)).toBeUndefined();
    });

    it('maps by the category path when the title alone does not match', async () => {
        const { categoryPath } = await import('../src/transform.js');
        expect(categoryPath('https://builtbybit.com/resources/websites/tebex/templates-themes/')).toBe('websites tebex templates themes');
        const r = { ...base, Category: { title: 'Templates', category_url: 'https://builtbybit.com/resources/websites/tebex/templates-themes/' } };
        expect(toListing(r, { categoryMap: DEFAULT_CATEGORY_MAP }).listing?.category).toBe('web-tebex');
    });
});
