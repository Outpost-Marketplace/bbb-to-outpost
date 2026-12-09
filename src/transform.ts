// BuiltByBit listing → Outpost import payload.

import TurndownService from 'turndown';
import type { BbbResource } from './bbb.js';

export interface OutpostListing {
    name: string;
    summary?: string | null;
    tagline?: string | null;
    category: string;
    description?: string | null;
    price_minor: number;
    external_url?: string;
    cover_url?: string;
    gallery_urls?: string[];
}

/**
 * Keyword → Outpost subcategory slug. Checked against the BuiltByBit category
 * title (lowercased), first match wins. Override or extend with --category-map.
 */
export const DEFAULT_CATEGORY_MAP: Record<string, string> = {
    // Discord
    'discord bot': 'discord-bots',
    'discord graphic': 'discord-graphics',
    'discord emote': 'discord-graphics',
    discord: 'discord-other',
    // Roblox
    'roblox game': 'roblox-game-setups',
    'roblox map': 'roblox-maps',
    'roblox script': 'roblox-scripts',
    'roblox vehicle': 'roblox-vehicles',
    'roblox weapon': 'roblox-weapons',
    'roblox model': 'roblox-models',
    'roblox cloth': 'roblox-clothing',
    'roblox ui': 'roblox-graphics-ui',
    'roblox graphic': 'roblox-graphics-ui',
    'roblox animation': 'roblox-animations-vfx',
    'roblox vfx': 'roblox-animations-vfx',
    'roblox audio': 'roblox-audio',
    roblox: 'roblox-scripts',
    // Hytale
    'hytale plugin': 'hytale-plugins',
    'hytale mod': 'hytale-mods',
    'hytale setup': 'hytale-server-setups',
    'hytale build': 'hytale-builds',
    'hytale model': 'hytale-models',
    'hytale texture': 'hytale-textures',
    'hytale config': 'hytale-configs',
    hytale: 'hytale-other',
    // Websites and web software
    'tebex website': 'web-tebex-websites',
    tebex: 'web-tebex',
    paynow: 'web-paynow',
    pterodactyl: 'web-pterodactyl',
    namelessmc: 'web-namelessmc',
    xenforo: 'web-xenforo',
    invision: 'web-invision',
    whmcs: 'web-whmcs',
    paymenter: 'web-paymenter',
    leaderos: 'web-leaderos',
    ghost: 'web-ghost',
    shopify: 'web-shopify',
    wix: 'web-wix',
    squarespace: 'web-squarespace',
    webstore: 'web-other-webstores',
    website: 'web-standalone',
    web: 'web-other',
    // Minecraft (checked after the others: many BuiltByBit categories mention it)
    'server setup': 'minecraft-server-setups',
    'server jar': 'minecraft-server-jars',
    'resource pack': 'minecraft-textures',
    texture: 'minecraft-textures',
    skript: 'minecraft-skripts',
    config: 'minecraft-configs',
    setup: 'minecraft-server-setups',
    build: 'minecraft-builds',
    map: 'minecraft-builds',
    world: 'minecraft-builds',
    schematic: 'minecraft-builds',
    '3d': '3d-props',
    'minecraft graphic': 'minecraft-graphics',
    model: 'minecraft-models',
    plugin: 'minecraft-plugins',
    minecraft: 'minecraft-other',
    // Art and sound
    logo: 'graphics-logos',
    banner: 'graphics-banners',
    'ui kit': 'graphics-ui-kits',
    graphic: 'graphics-ui-kits',
    music: 'audio-music',
    loop: 'audio-loops',
    sound: 'audio-sfx',
    audio: 'audio-sfx',
};

export function mapCategory(title: string | undefined, map: Record<string, string>): string | undefined {
    const t = (title ?? '').toLowerCase();
    if (!t) return undefined;
    if (map[t]) return map[t];
    for (const [keyword, slug] of Object.entries(map)) {
        if (t.includes(keyword)) return slug;
    }
    return undefined;
}

const turndown = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced' });
// BuiltByBit spoilers/embeds come through as divs; keep their text.
turndown.remove(['script', 'style', 'iframe']);

export function htmlToMarkdown(html: string | undefined): string | null {
    if (!html?.trim()) return null;
    const md = turndown.turndown(html).replace(/\n{3,}/g, '\n\n').trim();
    return md.length > 50000 ? md.slice(0, 49990).trimEnd() + '\n\n…' : md;
}

/** Price in minor units. null when the listing's currency isn't USD (Outpost prices are USD). */
export function priceMinor(r: BbbResource): { minor: number; currency: string } {
    const value = r.ListPrice?.value ?? r.price ?? 0;
    const currency = (r.ListPrice?.currency ?? r.currency ?? 'USD').toUpperCase();
    return { minor: Math.max(0, Math.round(value * 100)), currency };
}

function clip(text: string | undefined, max: number): string | null {
    const t = (text ?? '').trim();
    if (!t) return null;
    return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
}

/** "https://builtbybit.com/resources/websites/tebex/templates-themes/" → "websites tebex templates themes" */
export function categoryPath(url: string | undefined): string | undefined {
    if (!url) return undefined;
    try {
        const path = new URL(url).pathname.replace(/^\/resources\//, '');
        return path.split(/[/-]+/).filter(Boolean).join(' ') || undefined;
    } catch {
        return undefined;
    }
}

/**
 * The API hands out http:// card thumbnails (?preset=cardr2). Outpost fetches
 * https only, and the attachment without the preset is the full-size image.
 */
export function fullImage(url: string | null | undefined): string | undefined {
    if (!url) return undefined;
    try {
        const u = new URL(url);
        u.protocol = 'https:';
        u.searchParams.delete('preset');
        return u.toString();
    } catch {
        return undefined;
    }
}

export interface TransformResult {
    listing?: OutpostListing;
    warnings: string[];
    error?: string;
}

export function toListing(r: BbbResource, opts: { categoryMap: Record<string, string>; defaultCategory?: string }): TransformResult {
    const warnings: string[] = [];

    // The title first ("Tebex templates & themes"), then its place in BuiltByBit's tree ("websites tebex templates themes").
    const path = categoryPath(r.Category?.category_url);
    const category = mapCategory(r.Category?.title, opts.categoryMap) ?? mapCategory(path, opts.categoryMap) ?? opts.defaultCategory;
    if (!category) {
        return { warnings, error: `No Outpost category for BuiltByBit category "${r.Category?.title ?? r.category_id ?? '?'}". Add it to a --category-map file, or pass --default-category.` };
    }

    const { minor, currency } = priceMinor(r);
    if (currency !== 'USD') warnings.push(`Price is in ${currency}; imported the same number as USD. Check it before submitting.`);

    let name = r.title.trim();
    if (name.length > 60) {
        warnings.push('Name was longer than 60 characters and was shortened.');
        name = name.slice(0, 60).trimEnd();
    }

    const gallery = (r.carousel_image_urls ?? []).filter(Boolean);
    if (gallery.length > 10) warnings.push(`Only the first 10 of ${gallery.length} gallery images are imported.`);

    return {
        warnings,
        listing: {
            name,
            tagline: clip(r.summary, 160),
            summary: clip(r.summary, 80),
            category,
            description: htmlToMarkdown(r.Description?.html),
            price_minor: minor,
            external_url: r.url,
            cover_url: fullImage(r.cover_image_url),
            gallery_urls: gallery.slice(0, 10).map((u) => fullImage(u)).filter((u): u is string => u !== undefined),
        },
    };
}
