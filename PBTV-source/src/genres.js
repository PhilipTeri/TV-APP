// PBTV's own sections. Instead of the provider's categories ("Netflix US", "4K Movies", "Top 10")
// every title is sorted into a genre, using the category name, the title's genre info and its name.

const VOD = [
  ['Kids & Family', /\b(kids?|children|child|family|familia|famille|familie|infantil|enfants?|kinder|cartoons?|animated|animations?|animaci[oó]n|anima[cç][aã]o|disney|pixar|dreamworks|nick(elodeon)?|junior)\b/],
  ['Anime', /\banime\b/],
  ['Action & Adventure', /\b(action|adventure|aventura|aventure|abenteuer|acci[oó]n|a[cç][aã]o|martial|kung\s*fu|super\s*heroe?s?|superheroe?s?|marvel|war|western|spy)\b/],
  ['Comedy', /\b(comed(y|ies)|comedia|com[eé]die|kom[oö]die|komedi|sitcoms?|stand[\s-]?up)\b/],
  ['Thriller & Crime', /\b(thrillers?|crime|mystery|mysteries|suspense|detective|police|policier|krimi|heist)\b/],
  ['Horror', /\b(horror|terror|scary|halloween|slasher|zombies?)\b/],
  ['Sci-Fi & Fantasy', /\b(sci[\s-]?fi|science\s*fiction|fantasy|fantas[ií]a)\b/],
  ['Romance', /\b(romance|romantic|rom[\s-]?coms?)\b/],
  ['Drama', /\b(dramas?)\b/],
  ['Documentaries', /\b(documentar(y|ies)|docu\w*|docs|nature|history|biograph(y|ies)|nat\s*geo|national\s*geographic|discovery)\b/],
  ['Reality & Talk', /\b(reality|game\s*shows?|talk\s*shows?|cooking|lifestyle)\b/],
  ['Sports', /\b(sports?|football|soccer|boxing|wwe|ufc|formula\s*1|nba|nfl|racing)\b/],
  ['Music', /\b(music|musicals?|concerts?)\b/]
];
const HOLIDAY = /\b(christmas|xmas|holidays?|navidad|natal|no[eë]l|weihnacht\w*)\b/;

const LIVE = [
  ['24/7 Channels', /\b24\s*\/\s*7\b|\b247\b/],
  ['Sports', /\b(sports?|espn\w*|tsn\d*|sportsnet|sky\s*sports?|bt\s*sports?|tnt\s*sports?|bein|dazn|golf|tennis|nba|nfl|nhl|mlb|ufc|wwe|boxing|f1|racing|football|soccer|cricket|rugby|eurosport|premier\s*league|la\s*liga|bundesliga|serie\s*a|motorsports?|nfl\s*network|fight)\b/],
  ['Events & PPV', /\b(ppv|pay\s*per\s*view|live\s*events?|events?)\b/],
  ['News', /\b(news\w*|cnn|msnbc|cnbc|bloomberg|al\s*jazeera|euronews|france\s*24|weather|cp24|parliament|cpac|c-?span)\b/],
  ['Kids', /\b(kids?|children|cartoons?|disney\s*(jr|junior|channel|xd)|nick(elodeon|\s*jr)?|nicktoons|boomerang|treehouse|ytv|baby\s*tv|pbs\s*kids|teletoon|cartoonito)\b/],
  ['Movies', /\b(movies?|cinemas?|cin[eé]|films?|hbo\w*|showtime|starz\w*|cinemax|crave\w*|tmc|epix|mgm\+?|sky\s*cinema|tcm|hallmark|lifetime\s*movies?)\b/],
  ['Documentary & Lifestyle', /\b(discovery|nat\s*geo\w*|national\s*geographic|history|animal\s*planet|science|documentar\w*|hgtv|food\s*network|tlc|travel|cooking|investigation|smithsonian)\b/],
  ['Music', /\b(music|mtv\w*|vh1|cmt|much|radio|stingray)\b/],
  ['Entertainment', /\b(entertainment|general|local|variety|abc|nbc|cbs|fox|cw|pbs|ctv\w*|global|cbc|citytv|itv\w*|bbc\s*(one|two|three|four)|channel\s*[45]|e!|bravo|fx\w*|tbs|tnt|usa\s*network|comedy\s*central|syfy|paramount|amc|a\s*&\s*e|w\s*network|showcase|slice)\b/]
];

export const VOD_ORDER = VOD.map(g => g[0]).concat(['Holiday']);
export const LIVE_ORDER = LIVE.map(g => g[0]);

function sortNewest(items) {
  return items.slice().sort((a, b) => (b.added || 0) - (a.added || 0));
}

// returns [{name, items}] in a fixed, sensible order; "More …" collects what couldn't be placed
export function buildGenres(items, type) {
  const buckets = {}, rest = [];
  const add = (g, it) => { (buckets[g] = buckets[g] || []).push(it); };
  if (type === 'live') {
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const cat = String(it.catName || '').toLowerCase(), nm = String(it.name || '').toLowerCase();
      let g = '';
      for (let j = 0; j < LIVE.length && !g; j++) if (LIVE[j][1].test(cat)) g = LIVE[j][0];
      for (let j = 0; j < LIVE.length && !g; j++) if (LIVE[j][1].test(nm)) g = LIVE[j][0];
      if (g) add(g, it); else rest.push(it);
    }
    const out = LIVE_ORDER.filter(g => buckets[g]).map(g => ({ name: g, items: buckets[g] }));
    if (rest.length) out.push({ name: 'More Channels', items: rest });
    return out;
  }
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const text = (String(it.catName || '') + ' | ' + String(it.genre || '')).toLowerCase();
    const found = [];
    for (let j = 0; j < VOD.length && found.length < 2; j++) if (VOD[j][1].test(text)) found.push(VOD[j][0]);
    if (found[0] === 'Kids & Family') found.length = 1; // kids titles stay in Kids only
    found.forEach(g => add(g, it));
    const holiday = HOLIDAY.test(text + ' ' + String(it.name || '').toLowerCase());
    if (holiday) add('Holiday', it);
    it._genres = holiday ? found.concat(['Holiday']) : found.slice();
    if (!found.length && !holiday) rest.push(it);
  }
  const out = VOD_ORDER.filter(g => buckets[g]).map(g => ({ name: g, items: sortNewest(buckets[g]) }));
  if (rest.length) out.push({ name: type === 'movie' ? 'More Movies' : 'More Series', items: sortNewest(rest) });
  return out;
}

export function topRated(items, n) {
  const r = items.filter(it => +it.rating >= 7);
  if (r.length < 10) return [];
  return r.sort((a, b) => (+b.rating) - (+a.rating) || (b.added || 0) - (a.added || 0)).slice(0, n);
}

// A provider category that is really just one genre ("EN | Horror", "Anime Series", "Kids Movies"):
// returns that PBTV genre, so hiding the category also takes the genre's row away.
// Brand categories ("Marvel", "Netflix") are not treated as a genre.
export function genreOfCategory(name) {
  const s = String(name || '').toLowerCase()
    .replace(/[\[(|][^\])|]*[\])|]/g, ' ')
    .replace(/^\s*[a-z]{2,3}\s*[|:]\s*/, ' ')
    .replace(/\b(movies?|series|films?|tv|shows?|4k|uhd|hd|fhd|vod|new|top|best|en|us|uk|ca|english)\b/g, ' ')
    .replace(/[^a-z&\- ]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s || s.length > 24) return '';
  for (let i = 0; i < VOD.length; i++) {
    const g = VOD[i][0];
    const stem = g.toLowerCase().split(/[^a-z]/)[0].slice(0, 5);
    if (VOD[i][1].test(s) && s.replace(/[^a-z]/g, '').indexOf(stem) >= 0) return g;
  }
  return '';
}
