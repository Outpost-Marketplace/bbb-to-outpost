import { describe, expect, it } from 'vitest';
import { cleanUrl, descriptionToMarkdown } from '../src/description.js';

const md = (html: string) => descriptionToMarkdown({ html }).markdown;

describe('descriptionToMarkdown: leftover BBCode in the HTML', () => {
    it('drops styling Outpost has no equivalent for, keeping the words', () => {
        const out = md('<p>[CENTER][SIZE=6][COLOR=#ff0000][FONT=Arial]Big red title[/FONT][/COLOR][/SIZE][/CENTER]</p>');
        expect(out).toBe('Big red title');
    });

    it('drops unpaired tags too', () => {
        expect(md('<p>[CENTER]Hello</p><p>world[/SIZE]</p>')).toBe('Hello\n\nworld');
    });

    it('turns formatting, links and images into markdown', () => {
        const out = md('<p>[B]Bold[/B] [I]it[/I] [S]old[/S] [URL=https://example.com]site[/URL] [IMG]https://i.imgur.com/a.png[/IMG]</p>');
        expect(out).toBe('**Bold** *it* ~~old~~ [site](https://example.com/) ![](https://i.imgur.com/a.png)');
    });

    it('turns lists, headings, quotes and spoilers into their markdown form', () => {
        const out = md('[HEADING=1]Features[/HEADING][LIST][*]Claims[*]Trust[/LIST][QUOTE]Great[/QUOTE][SPOILER=Commands]/claim[/SPOILER]');
        expect(out).toContain('## Features');
        expect(out).toContain('- Claims\n- Trust');
        expect(out).toContain('> Great');
        expect(out).toContain('**Commands**');
        expect(out).toContain('/claim');
        expect(out).not.toMatch(/\[\/?[A-Z]+/);
    });

    it('turns embedded videos into a link and drops attachments it can’t resolve', () => {
        const out = md('<p>[MEDIA=youtube]dQw4w9WgXcQ[/MEDIA] [ATTACH type="full"]123[/ATTACH]</p>');
        expect(out).toBe('[Watch the video on YouTube](https://www.youtube.com/watch?v=dQw4w9WgXcQ)');
    });
});

describe('descriptionToMarkdown: XenForo HTML', () => {
    it('uses the original image, not the proxy', () => {
        const out = md('<img src="https://builtbybit.com/proxy.php?image=https%3A%2F%2Fi.imgur.com%2Fx.png&amp;hash=abc" class="bbImage" alt="Shot">');
        expect(out).toBe('![Shot](https://i.imgur.com/x.png)');
        expect(md('<img src="/placeholder.gif" data-url="https://i.imgur.com/y.png" class="bbImage">')).toBe('![](https://i.imgur.com/y.png)');
    });

    it('replaces smilies with their text and video players with a link', () => {
        expect(md('<p>Nice <img class="smilie smilie--emoji" alt="🔥" src="x.png"></p>')).toBe('Nice 🔥');
        expect(md('<span data-s9e-mediaembed="youtube"><iframe src="https://www.youtube.com/embed/abcdefghijk"></iframe></span>')).toBe(
            '[Watch the video on YouTube](https://www.youtube.com/watch?v=abcdefghijk)',
        );
    });

    it('shows spoilers open with their title, without the button chrome', () => {
        const html =
            '<div class="bbCodeSpoiler"><button class="bbCodeSpoiler-button"><span class="bbCodeSpoiler-button-title">Spoiler: Permissions</span></button>' +
            '<div class="bbCodeSpoiler-content"><div class="bbCodeBlock bbCodeBlock--spoiler"><div class="bbCodeBlock-content">claim.use</div></div></div></div>';
        expect(md(html)).toBe('**Permissions**\n\nclaim.use');
    });

    it('drops "Code:" and "Click to expand..." chrome but keeps the code', () => {
        const html =
            '<div class="bbCodeBlock bbCodeBlock--code"><div class="bbCodeBlock-title">Code:</div><div class="bbCodeBlock-content"><pre class="bbCodeCode"><code>/claim</code></pre></div></div>' +
            '<blockquote class="bbCodeBlock bbCodeBlock--quote"><div class="bbCodeBlock-content">Hi</div><div class="bbCodeBlock-expandLink">Click to expand...</div></blockquote>';
        const out = md(html);
        expect(out).toContain('```\n/claim\n```');
        expect(out).toContain('> Hi');
        expect(out).not.toMatch(/Code:|Click to expand/);
    });

    it('keeps tables as markdown tables', () => {
        expect(md('<table><tr><th>Cmd</th><th>Use</th></tr><tr><td>/c</td><td>claim</td></tr></table>')).toContain('| Cmd | Use |');
    });

    it('drops links that aren’t http(s) and empty links', () => {
        expect(md('<p><a href="javascript:alert(1)">x</a> <a href="https://e.com"></a>ok</p>')).toBe('x ok');
    });

    it('warns about images on hosts whose links expire', () => {
        const r = descriptionToMarkdown({ html: '<img src="https://cdn.discordapp.com/attachments/1/2/a.png">' });
        expect(r.warnings.join(' ')).toMatch(/1 description image is hosted on Discord/);
    });
});

describe('descriptionToMarkdown: BBCode only', () => {
    it('converts a BBCode-only description and escapes stray HTML', () => {
        const r = descriptionToMarkdown({ bbcode: '[CENTER][B]LandClaim[/B][/CENTER]\n\nClaims <script>x</script> for you.\n[LIST]\n[*]Fast\n[*]Simple\n[/LIST]' });
        expect(r.markdown).toContain('**LandClaim**');
        expect(r.markdown).toContain('- Fast\n- Simple');
        // Escaped, so Outpost shows it as text instead of treating it as HTML.
        expect(r.markdown).toContain('Claims \\<script>x\\</script> for you.');
        expect(r.markdown).not.toMatch(/\[\/?[A-Z]+\]/);
    });

    it('keeps command arguments in angle brackets', () => {
        expect(md('<p>/claim &lt;player&gt;</p>')).toBe('/claim \\<player>');
    });

    it('leaves ordinary square brackets in text alone', () => {
        expect(md('<p>[i love this] [Beta]</p>')).toBe('\\[i love this\\] \\[Beta\\]');
    });

    it('returns null for an empty description', () => {
        expect(descriptionToMarkdown(undefined).markdown).toBeNull();
        expect(descriptionToMarkdown({ html: '  ' }).markdown).toBeNull();
    });
});

describe('cleanUrl', () => {
    it('upgrades http, unwraps proxies and rejects other schemes', () => {
        expect(cleanUrl('http://a.com/x.png')).toBe('https://a.com/x.png');
        expect(cleanUrl('//a.com/x.png')).toBe('https://a.com/x.png');
        expect(cleanUrl('data:image/png;base64,AAA')).toBeNull();
        expect(cleanUrl('javascript:alert(1)')).toBeNull();
    });
});
