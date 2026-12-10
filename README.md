# bbb-to-outpost

Move your listings from [BuiltByBit](https://builtbybit.com) to [Outpost](https://useoutpost.co.uk) in one command, on your own computer, with your own API keys.

> **Easier way:** you can now import straight from the Outpost website, with nothing to install. Go to **Dashboard → Resources → Import from BuiltByBit**, paste your BuiltByBit API key, and pick the listings you want. Outpost uses the key for that import only and never saves it. This script still works if you'd rather run the import on your own machine.

- **Your keys stay with you.** The script runs on your machine and talks to the two APIs directly. Nothing goes through anyone else.
- **API only.** It reads your account and your listings through BuiltByBit's official API. It never scrapes pages.
- **Nothing goes live by itself.** Listings land on Outpost as **drafts**. You check each one, upload the file and submit it for review.
- **Safe to run again.** A second run updates the same drafts. It never touches a listing you've already submitted or that's live.

## What moves

| | |
| --- | --- |
| Title, summary, description | Yes. The description is converted to Markdown Outpost can show: BBCode is turned into the closest match, styling Outpost doesn't have (colours, sizes, fonts, alignment) is removed with the words kept, spoilers are shown open, and videos become a link |
| Category | Yes, mapped to the closest Outpost category (you can override it) |
| Price | Yes (Outpost prices are in USD, see below) |
| Cover image and gallery | Yes (up to 10 gallery images) |
| Your avatar | Yes |
| Files | No, you upload the current version of each listing on Outpost |
| Bio and banner | No, BuiltByBit's API doesn't share them, so add them on Outpost |
| Buyers, licences, reviews | No |

## You need

1. **Node.js 22 or newer** ([nodejs.org](https://nodejs.org)).
2. **A BuiltByBit API key.** BuiltByBit → Account → API. BuiltByBit only gives API keys to Ultimate members.
3. **An Outpost API key.** Sign up on Outpost, turn on creator mode (Sell on Outpost), then go to Settings → Developer → New token and tick **Import your listings from BuiltByBit**.

## Run it

```sh
git clone https://github.com/Outpost-Marketplace/bbb-to-outpost.git
cd bbb-to-outpost
npm install
cp .env.example .env
```

Open `.env` and paste your two keys into `BBB_TOKEN` and `OUTPOST_TOKEN`. Then:

```sh
# See what would happen. Reads BuiltByBit and checks your Outpost key, changes nothing.
npm run migrate -- --dry-run

# Do it.
npm run migrate
```

It prints what it did (created, updated, skipped, failed) with a link to each draft, and saves a full report in `reports/`.

### Options

| Option | |
| --- | --- |
| `--dry-run` | Show what would be imported without changing anything on Outpost |
| `--only 123,456` | Only these BuiltByBit resource ids |
| `--category-map map.json` | Your own category mapping, checked before the built-in one (see below) |
| `--default-category <slug>` | The Outpost category for listings that can't be mapped, e.g. `minecraft-other` |
| `--no-profile` | Don't import your avatar |
| `--report <file>` | Where to save the JSON report |

### Categories

Each listing is matched by keywords in its BuiltByBit category, like "plugin" → `minecraft-plugins` or "discord bot" → `discord-bots`. If a listing can't be matched, the run reports it as failed and tells you which category it had. Then either:

- pass `--default-category minecraft-other` (any Outpost subcategory slug), or
- make a `map.json` like this and pass `--category-map map.json`:

```json
{
  "anti-cheat": "minecraft-plugins",
  "tebex templates": "web-tebex"
}
```

You can find every category slug at `https://api.useoutpost.co.uk/v1/categories`.

## After

1. Open each draft on Outpost (the links are in the output and the report).
2. Upload the listing's file, check the details, and submit it for review.
3. **Prices:** Outpost lists in USD. A listing priced in another currency keeps the same number and gets a warning, so check those.
4. **Revoke both keys** when you're done: BuiltByBit → Account → API, and Outpost → Settings → Developer.

## Privacy and safety

- Your keys are only read from `.env` (which git ignores) and only sent to the API they belong to.
- The Outpost key can only import into your own account, and only as drafts.
- Requests to BuiltByBit go one at a time with a pause between them, and back off if BuiltByBit asks it to.

## Development

```sh
npm test
npm run typecheck
```

Outpost's import endpoints are in its public API docs: `PUT /v1/creator/import/profile` and `PUT /v1/creator/import/resources/builtbybit/{id}` on `api.useoutpost.co.uk`.

MIT licence.
