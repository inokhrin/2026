import { readFile, rename, writeFile } from 'node:fs/promises';
import { archive, archiveInventory, archiveItem, capturePattern, sources } from './sources.mjs';

const data = new URL('../data/', import.meta.url);
const articlePath = /^\/(?:live\/|interactive\/)?\d{4}\/\d{2}\/\d{2}\/.+/;
const foxArticlePath = /^\/(?:politics|us|world|health|entertainment|media|lifestyle|science|sports|outkick-sports|tech|travel|opinion|food-drink|auto|real-estate|faith-values|live-news)\/[a-z0-9][a-z0-9-]+\/?$/;
const combinedCard = /<\/?[a-z][^>]*>|\d+\s+min\s+(?:read|listen)$|Candidate\s+Party Votes/i;
const relatedOrWidget = /^(?:LIVE(?=[A-Z])|The Daily(?=[A-Z])|The Headlines(?=[A-Z])|And the\b|See (?:Photos|the Menu)\b)|See more updates\s*›$/;
const cnnLabel = /^(?:•|Analysis(?:\s*by\s+.+)?|Opinion(?:\s*by\s+.+)?|(?:KFile )?For Subscribers|CNN Investigates|Exclusive|Explainer|Fact Check|Politics|Entertainment|Business|Health|Science|US|World|Weather|Travel|Live Updates(?:.*ago)?|\d+\s+(?:min|hr|hrs|hours?|days?)\s+ago)$/i;
const cnnNonHeadline = /^(?:Read the lawsuit|Tracking Khamenei|Primary elections|Red carpet fashion)$/i;

function nytimesLeads(links) {
  const eligible = [];
  for (const { text, url, top, left, right, bottom } of links) {
    const headline = text.trim();
    const article = URL.parse(url);
    const height = bottom - top;
    if (article?.origin !== 'https://www.nytimes.com' || !articlePath.test(article.pathname) ||
        article.hash || !headline || combinedCard.test(headline) || relatedOrWidget.test(headline)) continue;

    // The sampled desktop captures have the main news rail at x=50–880.
    // Related-story links use a smaller, roughly 19.2 px line height.
    const smallType = Math.abs(height - Math.round(height / 19.2) * 19.2) < 0.25;
    if (left < 40 || right > 890 || right - left < 190 || top < 150 || top >= 1050 ||
        height < 21 || height > 130 || smallType) continue;

    article.search = '';
    eligible.push({ headline, url: article.href, left, top });
  }
  eligible.sort((a, b) => a.top - b.top || a.left - b.left);
  const lead = eligible[0];
  if (!lead || lead.top > 450) return [];
  return eligible.filter(({ top }) => top <= lead.top + 650);
}

function cnnLeads(links) {
  // A trending bar can carry real article URLs, and a streaming shelf can push the lead down.
  const trendingEnd = Math.max(105, ...links.filter(({ text, top }) =>
    top > 100 && top < 620 && /^Trending\b/i.test(text.trim())).map(({ bottom }) => bottom));
  const eligible = [];
  for (const { text, url, top, left, right, bottom } of links) {
    const article = URL.parse(url);
    const width = right - left;
    const height = bottom - top;
    if (article?.origin !== 'https://www.cnn.com' || !articlePath.test(article.pathname) ||
        article.hash || top <= trendingEnd || top > 1500 || left < 16 || left >= 875 ||
        width < 200 || height > 275 || /^\s*(?:Video|Streaming Now|function\s)/i.test(text) ||
        (height > 140 && Math.abs(height / width - 9 / 16) < 0.035)) continue;

    // The anchor text can be kicker, title, and summary on separate lines.
    const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const headline = lines.find(line => !cnnLabel.test(line));
    const hero = lines.at(-1)?.replace(/\s+/g, ' ') === 'Show all';
    if (!headline || headline.length < 16 || combinedCard.test(headline) || cnnNonHeadline.test(headline) ||
        lines.some(line => /^\d{1,2}:\d{2}$/.test(line)) ||
        (height < 25 && !hero && width < 480)) continue;

    article.search = '';
    eligible.push({ headline, url: article.href, left, top });
  }
  eligible.sort((a, b) => a.top - b.top || a.left - b.left);
  const lead = eligible[0];
  if (!lead || lead.top > 1050) return [];
  return eligible.filter(({ top }) => top <= lead.top + 500);
}

function foxLeads(links) {
  const eligible = [];
  for (const { text, url, top, left, right, bottom } of links) {
    const article = URL.parse(url);
    const headline = text.trim();
    const height = bottom - top;
    if (article?.origin !== 'https://www.foxnews.com' || !foxArticlePath.test(article.pathname) ||
        article.hash || headline.length < 16 || !/\p{Ll}/u.test(headline) || combinedCard.test(headline) ||
        top < 145 || top > 1375 || left < 16 || right > 960 || right - left < 160 || height < 20) continue;

    article.search = '';
    eligible.push({ headline, url: article.href, left, top });
  }
  eligible.sort((a, b) => a.top - b.top || a.left - b.left);
  // The hero can sit lower when an ad or promo precedes it. Its article title is
  // beside the lead photo. In the grid below it, titles align with their card edges.
  const lead = eligible.find(({ left, top }) => left >= 480 && top <= 550);
  const cards = eligible.filter(({ left, top }) => top >= (lead ? lead.top + 355 : 500) &&
    [24, 341, 658].some(edge => Math.abs(left - edge) < 8));
  const firstRow = cards[0]?.top ?? Infinity;
  const firstCards = firstRow <= (lead?.top ?? 300) + 850
    ? cards.filter(({ top }) => top <= firstRow + 25) : [];
  return lead ? [lead, ...firstCards] : firstCards;
}

const leadSelectors = { nytimes: nytimesLeads, cnn: cnnLeads, foxnews: foxLeads };

async function writeJson(name, value) {
  const temporary = new URL(`${name}.${process.pid}.tmp`, data);
  await writeFile(temporary, JSON.stringify(value, null, 2) + '\n', 'utf8');
  await rename(temporary, new URL(name, data));
}

async function importSource(source) {
  const inventory = JSON.parse(await readFile(archiveInventory(source), 'utf8'));
  const pattern = capturePattern(source);
  const captures = inventory.files.flatMap(({ name }) => {
    const match = pattern.exec(name);
    return match ? [{ name, date: match[1] }] : [];
  }).sort((a, b) => a.name.localeCompare(b.name));
  const through = captures.at(-1)?.date;
  if (!through) throw new Error(`${source.label}: no dated hyperlink captures in the inventory.`);

  const days = new Map();
  for (const day = new Date('2026-01-01'); day.toISOString().slice(0, 10) <= through;
    day.setUTCDate(day.getUTCDate() + 1)) {
    const date = day.toISOString().slice(0, 10);
    days.set(date, { date, listed: 0, read: 0, usable: 0 });
  }

  const stories = new Map();
  let unread = 0;
  const archiveDownload = `https://archive.org/download/${archiveItem(source)}/`;
  for (const { name, date } of captures) {
    const day = days.get(date);
    day.listed += 1;
    let links;
    try {
      links = JSON.parse(await readFile(new URL(`./${name}`, archive), 'utf8'));
      if (!Array.isArray(links)) throw new Error('Expected a hyperlink array');
    } catch (error) {
      if (error.code !== 'ENOENT') console.warn(`${name}: ${error.message}`);
      unread += 1;
      continue;
    }

    day.read += 1;
    const leads = leadSelectors[source.id](links);
    if (!leads.length) continue;
    day.usable += 1;
    for (const { headline, url, left, top } of leads) {
      const articleKey = new URL(url).pathname.replace(/\/$/, '');
      if (!stories.has(articleKey)) {
        stories.set(articleKey, {
          outlet: source.id, date, headline, url, capture: archiveDownload + encodeURIComponent(name),
          position: { left: Math.round(left), top: Math.round(top) },
        });
      }
    }
  }

  if (!stories.size) throw new Error(`${source.label}: no lead headlines found. Existing output is unchanged.`);
  console.log(`${source.label}: imported ${stories.size} distinct headlines from ${captures.length - unread} captures (${unread} unavailable).`);
  return { stories: [...stories.values()], coverage: { through, days: [...days.values()] } };
}

const headlines = [];
const outlets = {};
for (const source of sources) {
  const result = await importSource(source);
  headlines.push(...result.stories);
  outlets[source.id] = result.coverage;
}

function captureTime(story) {
  const filename = decodeURIComponent(story.capture.split('/').at(-1));
  return filename.slice(story.outlet.length + 1);
}

headlines.sort((a, b) => captureTime(a).localeCompare(captureTime(b)));
await writeJson('headlines.json', headlines);
await writeJson('coverage.json', { outlets });
