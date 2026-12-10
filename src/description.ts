// BuiltByBit description (XenForo HTML or raw BBCode) → markdown Outpost renders.
//
// Outpost descriptions are plain markdown: headings, bold, italic, strikethrough,
// links, https images, lists, quotes, code, tables and rules. No colours, font
// sizes, fonts, alignment, spoilers or embedded players. Anything Outpost can't
// show is turned into the closest thing it can, never left behind as [TAGS].

import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';

export interface DescriptionResult {
    markdown: string | null;
    warnings: string[];
}

const MAX = 50000;

/** Hosts whose image links stop working after a while, or only work while signed in. */
const SHORT_LIVED_HOSTS = ['cdn.discordapp.com', 'media.discordapp.net', 'i.gyazo.com', 'prnt.sc', 'prntscr.com'];

function escapeHtml(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function unquote(v: string): string {
    return v.trim().replace(/^(["'])(.*)\1$/, '$2');
}

/** https:// link, or null. Turns XenForo's image proxy links back into the original. */
export function cleanUrl(raw: string | undefined | null): string | null {
    if (!raw) return null;
    let v = raw.trim().replace(/&amp;/g, '&');
    if (v.startsWith('//')) v = 'https:' + v;
    try {
        let u = new URL(v);
        const proxied = u.pathname.endsWith('/proxy.php') ? (u.searchParams.get('image') ?? u.searchParams.get('link')) : null;
        if (proxied) u = new URL(proxied);
        if (u.protocol === 'http:') u.protocol = 'https:';
        if (u.protocol !== 'https:') return null;
        return u.toString();
    } catch {
        return null;
    }
}

function youtubeId(s: string): string | null {
    const m = s.match(/(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?v=|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
    if (m) return m[1] ?? null;
    return /^[A-Za-z0-9_-]{6,}$/.test(s.trim()) ? s.trim() : null;
}

function mediaLink(site: string, id: string): string {
    const s = site.toLowerCase();
    const yt = s === 'youtube' ? youtubeId(id) : null;
    if (yt) return `<p><a href="https://www.youtube.com/watch?v=${escapeHtml(yt)}">Watch the video on YouTube</a></p>`;
    if (s === 'vimeo' && /^\d+$/.test(id.trim())) return `<p><a href="https://vimeo.com/${id.trim()}">Watch the video on Vimeo</a></p>`;
    if (s === 'streamable') return `<p><a href="https://streamable.com/${escapeHtml(id.trim())}">Watch the video on Streamable</a></p>`;
    const url = cleanUrl(id);
    return url ? `<p><a href="${escapeHtml(url)}">${escapeHtml(url)}</a></p>` : '';
}

/**
 * Raw BBCode → HTML. Used for descriptions that only come as BBCode, and for
 * BBCode left as text inside the HTML (BuiltByBit leaves tags it couldn't
 * parse, such as an unclosed [CENTER], as literal text). Formatting Outpost
 * can't show (colour, size, font, alignment, indent) is dropped, its text kept.
 */
export function bbcodeToHtml(input: string, { escape }: { escape: boolean }): string {
    let s = escape ? escapeHtml(input) : input;
    const rep = (re: RegExp, fn: string | ((...m: string[]) => string)) => {
        // Repeat for nested tags of the same kind.
        for (let i = 0; i < 8; i++) {
            const next = s.replace(re, fn as never);
            if (next === s) break;
            s = next;
        }
    };

    // Content that must stay as it is.
    rep(/\[plain\]([\s\S]*?)\[\/plain\]/gi, (_m, t) => t.replace(/\[/g, '&#91;'));
    rep(/\[code(?:[= ][^\]]*)?\]([\s\S]*?)\[\/code\]/gi, (_m, t) => `<pre><code>${t.replace(/\[/g, '&#91;')}</code></pre>`);
    rep(/\[icode\]([\s\S]*?)\[\/icode\]/gi, (_m, t) => `<code>${t.replace(/\[/g, '&#91;')}</code>`);

    // Embeds and attachments.
    rep(/\[media=([a-z0-9_]+)(?:[^\]]*)\]([\s\S]*?)\[\/media\]/gi, (_m, site, id) => mediaLink(site, id));
    rep(/\[attach(?:[= ][^\]]*)?\][\s\S]*?\[\/attach\]/gi, '');
    rep(/\[img(?:[= ][^\]]*)?\]([\s\S]*?)\[\/img\]/gi, (_m, src) => {
        const url = cleanUrl(src);
        return url ? `<img src="${escapeHtml(url)}" alt="">` : '';
    });

    // Links and people.
    rep(/\[url=([^\]]+)\]([\s\S]*?)\[\/url\]/gi, (_m, href, text) => {
        const url = cleanUrl(unquote(href));
        return url ? `<a href="${escapeHtml(url)}">${text}</a>` : text;
    });
    rep(/\[url\]([\s\S]*?)\[\/url\]/gi, (_m, href) => {
        const url = cleanUrl(href);
        return url ? `<a href="${escapeHtml(url)}">${escapeHtml(url)}</a>` : href;
    });
    rep(/\[email(?:[= ][^\]]*)?\]([\s\S]*?)\[\/email\]/gi, '$1');
    rep(/\[user=[^\]]*\]([\s\S]*?)\[\/user\]/gi, '$1');

    // Structure.
    rep(/\[heading=([1-3])\]([\s\S]*?)\[\/heading\]/gi, (_m, n, t) => `<h${Number(n) + 1}>${t}</h${Number(n) + 1}>`);
    rep(/\[quote(?:[= ][^\]]*)?\]([\s\S]*?)\[\/quote\]/gi, '<blockquote>$1</blockquote>');
    rep(/\[spoiler(?:=([^\]]*))?\]([\s\S]*?)\[\/spoiler\]/gi, (_m, title, body) => `<p><strong>${title ? unquote(title) : 'Details'}</strong></p><div>${body}</div>`);
    rep(/\[ispoiler\]([\s\S]*?)\[\/ispoiler\]/gi, '$1');
    rep(/\[list=1\]([\s\S]*?)\[\/list\]/gi, (_m, body) => `<ol>${listItems(body)}</ol>`);
    rep(/\[list(?:[= ][^\]]*)?\]([\s\S]*?)\[\/list\]/gi, (_m, body) => `<ul>${listItems(body)}</ul>`);
    rep(/\[table\]([\s\S]*?)\[\/table\]/gi, (_m, body) => `<table>${body}</table>`);
    rep(/\[tr\]([\s\S]*?)\[\/tr\]/gi, '<tr>$1</tr>');
    rep(/\[th\]([\s\S]*?)\[\/th\]/gi, '<th>$1</th>');
    rep(/\[td\]([\s\S]*?)\[\/td\]/gi, '<td>$1</td>');

    // Inline.
    rep(/\[b\]([\s\S]*?)\[\/b\]/gi, '<strong>$1</strong>');
    rep(/\[i\]([\s\S]*?)\[\/i\]/gi, '<em>$1</em>');
    rep(/\[s\]([\s\S]*?)\[\/s\]/gi, '<del>$1</del>');

    // Styling Outpost doesn't have: keep the words, lose the tags (matched or not).
    s = s.replace(/\[\/?(?:center|left|right|justify|indent|color|size|font|u|sub|sup|align|highlight|bgcolor|fa|font-awesome)(?:=[^\]]*)?\]/gi, '');
    // Lone leftovers of the tags above that had no partner.
    s = s.replace(/\[\/?(?:b|i|s|quote|spoiler|ispoiler|list|url|img|media|heading|table|tr|td|th|code|icode|plain|user|email|attach)(?:=[^\]]*)?\]/gi, '');
    s = s.replace(/\[\*\]/g, '');
    s = s.replace(/\[hr\]/gi, '<hr>');
    return s;
}

function listItems(body: string): string {
    return body
        .split(/\[\*\]/)
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => `<li>${t}</li>`)
        .join('');
}

/** Raw BBCode text (no HTML) → HTML paragraphs. */
function bbcodeDocumentToHtml(bbcode: string): string {
    const html = bbcodeToHtml(bbcode.replace(/\r\n?/g, '\n'), { escape: true });
    return html
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p) => (/^<(?:h\d|ul|ol|pre|blockquote|table|hr|p|div)/.test(p) ? p : `<p>${p.replace(/\n/g, '<br>')}</p>`))
        .join('\n');
}

function classes(node: HTMLElement): string {
    return ` ${node.getAttribute?.('class') ?? ''} `;
}

function hasClass(node: Node, name: string): boolean {
    return node.nodeType === 1 && classes(node as HTMLElement).includes(` ${name} `);
}

function makeTurndown(): TurndownService {
    const td = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced', emDelimiter: '*' });
    td.use(gfm);
    // Outpost strips raw HTML from markdown, which would eat "/claim <player>".
    const escape = td.escape.bind(td);
    td.escape = (text: string) => escape(text).replace(/</g, '\\<');
    td.remove(['script', 'style', 'noscript', 'form', 'input', 'select', 'textarea']);

    // XenForo chrome around blocks: "Code:", "Click to expand...".
    td.addRule('xf-chrome', {
        filter: (n) => hasClass(n, 'bbCodeBlock-title') || hasClass(n, 'bbCodeBlock-expandLink') || hasClass(n, 'bbCodeBlock-shrinkLink'),
        replacement: () => '',
    });

    // Spoiler button: its title as a bold line, the hidden part shown underneath.
    td.addRule('xf-spoiler-button', {
        filter: (n) => hasClass(n, 'bbCodeSpoiler-button'),
        replacement: (content) => {
            const title = content.replace(/\*/g, '').trim().replace(/^Spoiler:?\s*/i, '');
            return `\n\n**${title || 'Details'}**\n\n`;
        },
    });

    // Images: the original link (not XenForo's proxy, not the lazy placeholder), https only.
    td.addRule('image', {
        filter: 'img',
        replacement: (_c, n) => {
            const el = n as HTMLElement;
            const url = cleanUrl(el.getAttribute('data-url') || el.getAttribute('data-src') || el.getAttribute('src'));
            if (!url || url.startsWith('data:')) return '';
            const alt = (el.getAttribute('alt') ?? '').replace(/[[\]]/g, '').trim();
            return `![${alt}](${url})`;
        },
    });

    // Embedded players: a link to the video.
    td.addRule('embed', {
        filter: (n) => n.nodeName === 'IFRAME' || (n.nodeType === 1 && (n as HTMLElement).hasAttribute?.('data-s9e-mediaembed')),
        replacement: (_c, n) => {
            const el = n as HTMLElement;
            const src = el.getAttribute('src') || el.querySelector?.('iframe')?.getAttribute('src') || el.getAttribute('data-s9e-mediaembed-src') || '';
            const yt = youtubeId(src.startsWith('http') || src.startsWith('//') ? src : '');
            if (yt) return `\n\n[Watch the video on YouTube](https://www.youtube.com/watch?v=${yt})\n\n`;
            const url = cleanUrl(src);
            return url ? `\n\n[${url}](${url})\n\n` : '';
        },
    });

    // Links: https only; a link whose text is empty disappears instead of leaving [](…).
    td.addRule('link', {
        filter: (n) => n.nodeName === 'A' && !!(n as HTMLElement).getAttribute('href'),
        replacement: (content, n) => {
            const url = cleanUrl((n as HTMLElement).getAttribute('href'));
            const text = content.trim();
            if (!url) return content;
            if (!text) return '';
            return `[${text}](${url})`;
        },
    });

    // Strikethrough as ~~text~~ (the plugin writes a single ~).
    td.addRule('strike', {
        filter: ['del', 's', 'strike'] as TurndownService.Filter,
        replacement: (content) => (content.trim() ? `~~${content}~~` : ''),
    });

    // Smilies and emoji images: their text.
    td.addRule('smilie', {
        filter: (n) => n.nodeName === 'IMG' && /\bsmilie\b|\bemoji\b/.test(classes(n as HTMLElement)),
        replacement: (_c, n) => (n as HTMLElement).getAttribute('alt') ?? '',
    });

    // Mentions: just the name.
    td.addRule('mention', {
        filter: (n) => n.nodeName === 'A' && hasClass(n, 'username'),
        replacement: (content) => content,
    });

    return td;
}

const turndown = makeTurndown();

export function descriptionToMarkdown(d: { html?: string; bbcode?: string } | undefined): DescriptionResult {
    const warnings: string[] = [];
    let html: string;
    if (d?.html?.trim()) {
        // BBCode BuiltByBit couldn't parse is still in the HTML as text.
        html = bbcodeToHtml(d.html, { escape: false });
    } else if (d?.bbcode?.trim()) {
        html = bbcodeDocumentToHtml(d.bbcode);
    } else {
        return { markdown: null, warnings };
    }

    let md = turndown
        .turndown(html)
        // Turndown pads list markers ("-   item"); Outpost doesn't need it.
        .replace(/^(\s*)([-*]|\d+\.)\s{2,}/gm, '$1$2 ')
        .replace(/[ \t]+$/gm, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

    const shortLived = [...md.matchAll(/!\[[^\]]*\]\((https:\/\/[^)\s]+)\)/g)].filter((m) => {
        try {
            return SHORT_LIVED_HOSTS.includes(new URL(m[1] ?? '').hostname);
        } catch {
            return false;
        }
    }).length;
    if (shortLived > 0) {
        warnings.push(`${shortLived} description image${shortLived === 1 ? ' is' : 's are'} hosted on Discord or a screenshot site, where links expire. Upload ${shortLived === 1 ? 'it' : 'them'} in the Outpost editor.`);
    }

    if (md.length > MAX) {
        warnings.push('The description was longer than 50,000 characters and was shortened.');
        md = md.slice(0, MAX - 10).trimEnd() + '\n\n…';
    }

    return { markdown: md || null, warnings };
}
