// Turns raw source data into categories + lookup maps, applying the user's
// language / category filters.

// Language & region tags IPTV providers put in names: "EN | News", "[FR] Sport", "|AR| Kids", "UK: Movies"
const ALIAS = {
  ENG: 'EN', FRA: 'FR', FRE: 'FR', GER: 'DE', DEU: 'DE', ESP: 'ES', SPA: 'ES', ITA: 'IT', POR: 'PT', ARA: 'AR',
  TUR: 'TR', RUS: 'RU', POL: 'PL', NLD: 'NL', DUT: 'NL', GB: 'UK', SWE: 'SE', NOR: 'NO', DAN: 'DK', FIN: 'FI', GRE: 'GR',
  ALB: 'AL', ROM: 'RO', HIN: 'IN', IND: 'IN', PAK: 'PK', PER: 'IR', FAR: 'IR', KUR: 'KU', 
  ENGLISH: 'EN', FRENCH: 'FR', GERMAN: 'DE', SPANISH: 'ES', ITALIAN: 'IT', PORTUGUESE: 'PT', ARABIC: 'AR',
  TURKISH: 'TR', RUSSIAN: 'RU', POLISH: 'PL', DUTCH: 'NL', HINDI: 'IN', PUNJABI: 'PA', URDU: 'PK',
  LATINO: 'LATINO', LA: 'LATINO', LAT: 'LATINO', AF: 'AFRICA', SOMALI: 'SO', TAMIL: 'TA', TELUGU: 'TE', MALAYALAM: 'ML', BANGLA: 'BD', BENGALI: 'BD', CARIB: 'CARIB', CANADA: 'CA', USA: 'US', AFRICA: 'AFRICA', EXYU: 'EXYU', 'EX-YU': 'EXYU', ASIA: 'ASIA'
};
const THREE = { ENG: 1, FRA: 1, FRE: 1, GER: 1, DEU: 1, ESP: 1, SPA: 1, ITA: 1, POR: 1, ARA: 1, TUR: 1, RUS: 1, POL: 1,
  NLD: 1, DUT: 1, SWE: 1, NOR: 1, DAN: 1, FIN: 1, GRE: 1, ALB: 1, ROM: 1, HIN: 1, IND: 1, PAK: 1, PER: 1, FAR: 1, KUR: 1, LAT: 1, USA: 1 };
// English-speaking languages/countries: on by default and listed first
export const ENGLISH = ['EN', 'US', 'UK', 'CA', 'AU', 'NZ', 'IE', 'JM', 'CARIB', 'CB'];
export const LANG_NAMES = {
  EN: 'English', FR: 'French', DE: 'German', ES: 'Spanish', IT: 'Italian', PT: 'Portuguese', AR: 'Arabic',
  TR: 'Turkish', RU: 'Russian', PL: 'Polish', NL: 'Dutch', UK: 'United Kingdom', US: 'USA', CA: 'Canada',
  SE: 'Swedish', NO: 'Norwegian', DK: 'Danish', FI: 'Finnish', GR: 'Greek', AL: 'Albanian', RO: 'Romanian',
  IN: 'India / Hindi', PK: 'Pakistan / Urdu', PA: 'Punjabi', IR: 'Persian', KU: 'Kurdish', LATINO: 'Latino',
  BR: 'Brazil', MX: 'Mexico', BE: 'Belgium', CH: 'Switzerland', AT: 'Austria', IE: 'Ireland', AU: 'Australia',
  NZ: 'New Zealand', ZA: 'South Africa', HU: 'Hungarian', CZ: 'Czech', SK: 'Slovak', BG: 'Bulgarian',
  HR: 'Croatian', RS: 'Serbian', BA: 'Bosnian', SI: 'Slovenian', MK: 'Macedonian', UA: 'Ukrainian',
  IL: 'Hebrew', KR: 'Korean', JP: 'Japanese', CN: 'Chinese', PH: 'Filipino', VN: 'Vietnamese', TH: 'Thai',
  EXYU: 'Ex-Yugoslavia', NORDIC: 'Nordic / Scandinavian', AFRICA: 'Africa', ASIA: 'Asia (other)',
  SO: 'Somali', ET: 'Ethiopia / Amharic', ER: 'Eritrea', KE: 'Kenya', NG: 'Nigeria', GH: 'Ghana', SD: 'Sudan',
  EG: 'Egypt', MA: 'Morocco', DZ: 'Algeria', TN: 'Tunisia', LB: 'Lebanon', SY: 'Syria', IQ: 'Iraq', JO: 'Jordan',
  SA: 'Saudi Arabia', ID: 'Indonesia', MY: 'Malaysia', CN: 'Chinese / Taiwan / Hong Kong', JP: 'Japanese', KR: 'Korean', TH: 'Thai', IL: 'Hebrew', AE: 'UAE', KW: 'Kuwait', QA: 'Qatar', BD: 'Bangla', LK: 'Sri Lanka', NP: 'Nepal',
  TA: 'Tamil', TE: 'Telugu', ML: 'Malayalam', AM: 'Armenian', GE: 'Georgian', AZ: 'Azerbaijani',
  CO: 'Colombia', CL: 'Chile', PE: 'Peru', VE: 'Venezuela', DO: 'Dominican Rep.', PR: 'Puerto Rico',
  HT: 'Haiti', JM: 'Jamaica', CB: 'Caribbean', CARIB: 'Caribbean', LT: 'Lithuanian', LV: 'Latvian', EE: 'Estonian',
  _: 'No language tag'
};
// things that look like tags but aren't
const NOT_TAG = { TV: 1, HD: 1, FHD: 1, SD: 1, UHD: 1, VIP: 1, PPV: 1, VOD: 1, '4K': 1, '24': 1, NEW: 1, ALL: 1, NF: 1, MY: 1, GO: 1, OK: 1, HBO: 1, MBC: 1, OSN: 1, ART: 1, TNT: 1, AMC: 1, FOX: 1, ABC: 1, CBS: 1, NBC: 1, SKY: 1, BT: 1, MIX: 1, KID: 1, NET: 1, BBC: 1, CNN: 1, ESPN: 1, NFL: 1, NBA: 1, NHL: 1, MLB: 1, UFC: 1, DAZN: 1 };

// Non-Latin alphabets -> language tag, so untagged Arabic/Cyrillic/etc. titles are caught too
const SCRIPTS = [
  ['AR', /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g],
  ['RU', /[\u0400-\u04FF]/g], ['IL', /[\u0590-\u05FF]/g], ['GR', /[\u0370-\u03FF]/g],
  ['IN', /[\u0900-\u097F]/g], ['BD', /[\u0980-\u09FF]/g], ['PA', /[\u0A00-\u0A7F]/g], ['TA', /[\u0B80-\u0BFF]/g],
  ['TE', /[\u0C00-\u0C7F]/g], ['ML', /[\u0D00-\u0D7F]/g], ['TH', /[\u0E00-\u0E7F]/g], ['AM', /[\u0530-\u058F]/g],
  ['GE', /[\u10A0-\u10FF]/g], ['ET', /[\u1200-\u137F]/g], ['KR', /[\uAC00-\uD7AF\u1100-\u11FF]/g],
  ['JP', /[\u3040-\u30FF]/g], ['CN', /[\u4E00-\u9FFF]/g]
];
export function scriptTag(name) {
  const s = String(name || '');
  if (!/[^\x00-\u024F]/.test(s)) return ''; // plain Latin: nothing to do
  const latin = (s.match(/[A-Za-z\u00C0-\u024F]/g) || []).length;
  let best = '', bestN = 0;
  for (let i = 0; i < SCRIPTS.length; i++) {
    const m = s.match(SCRIPTS[i][1]);
    if (m && m.length > bestN) { bestN = m.length; best = SCRIPTS[i][0]; }
  }
  if (best === 'CN' && (s.match(SCRIPTS[15][1]) || []).length) best = 'JP';
  return bestN && bestN >= latin * 0.5 ? best : '';
}
// language words anywhere in a name: "Netflix Arabic Series", "Movies (ARAB)"
const WORDS = /\b(brasil|brazil|brasileiro|portugal|mexico|méxico|españa|espana|deutschland|italia|sverige|norge|danmark|nederland|polska|türkiye|turkiye|svenska|svensk|norsk|norske|dansk|danske|suomi|suomeksi|deutsch|francais|français|espanol|español|italiano|portugues|português|nederlands|polski|turkce|türkçe|nordic|scandinavia\w*|english|arabic|arab|french|german|spanish|italian|portuguese|turkish|russian|polish|dutch|hindi|punjabi|urdu|persian|farsi|kurdish|somali|tamil|telugu|malayalam|bangla|bengali|latino|albanian|greek|romanian|swedish|norwegian|danish|finnish|hungarian|czech|serbian|croatian|bosnian|bulgarian|ukrainian|hebrew|korean|japanese|chinese|filipino|vietnamese|thai|africa|african|caribbean)\b/i;
const WORD_TAG = { BRASIL: 'BR', BRAZIL: 'BR', BRASILEIRO: 'BR', PORTUGAL: 'PT', MEXICO: 'MX', 'MÉXICO': 'MX', 'ESPAÑA': 'ES', ESPANA: 'ES', DEUTSCHLAND: 'DE', ITALIA: 'IT', SVERIGE: 'SE', NORGE: 'NO', DANMARK: 'DK', NEDERLAND: 'NL', POLSKA: 'PL', 'TÜRKIYE': 'TR', TURKIYE: 'TR', SVENSKA: 'SE', SVENSK: 'SE', NORSK: 'NO', NORSKE: 'NO', DANSK: 'DK', DANSKE: 'DK', SUOMI: 'FI', SUOMEKSI: 'FI', DEUTSCH: 'DE', FRANCAIS: 'FR', 'FRANÇAIS': 'FR', ESPANOL: 'ES', 'ESPAÑOL': 'ES', ITALIANO: 'IT', PORTUGUES: 'PT', 'PORTUGUÊS': 'PT', NEDERLANDS: 'NL', POLSKI: 'PL', TURKCE: 'TR', 'TÜRKÇE': 'TR', NORDIC: 'NORDIC', SCANDINAVIA: 'NORDIC', SCANDINAVIAN: 'NORDIC', ENGLISH: 'EN', ARABIC: 'AR', ARAB: 'AR', FRENCH: 'FR', GERMAN: 'DE', SPANISH: 'ES', ITALIAN: 'IT', PORTUGUESE: 'PT',
  TURKISH: 'TR', RUSSIAN: 'RU', POLISH: 'PL', DUTCH: 'NL', HINDI: 'IN', PUNJABI: 'PA', URDU: 'PK', PERSIAN: 'IR', FARSI: 'IR',
  KURDISH: 'KU', SOMALI: 'SO', TAMIL: 'TA', TELUGU: 'TE', MALAYALAM: 'ML', BANGLA: 'BD', BENGALI: 'BD', LATINO: 'LATINO',
  ALBANIAN: 'AL', GREEK: 'GR', ROMANIAN: 'RO', SWEDISH: 'SE', NORWEGIAN: 'NO', DANISH: 'DK', FINNISH: 'FI', HUNGARIAN: 'HU',
  CZECH: 'CZ', SERBIAN: 'RS', CROATIAN: 'HR', BOSNIAN: 'BA', BULGARIAN: 'BG', UKRAINIAN: 'UA', HEBREW: 'IL', KOREAN: 'KR',
  JAPANESE: 'JP', CHINESE: 'CN', FILIPINO: 'PH', VIETNAMESE: 'VN', THAI: 'TH', AFRICA: 'AFRICA', AFRICAN: 'AFRICA', CARIBBEAN: 'CARIB' };
// trailing tag: "Netflix Series | AR", "Kids (FR)", "Movies - DE"
function suffixTag(s) {
  const m = /(?:\||\[|\(|\s-)\s*([A-Z]{2,3})\s*[\])|]?\s*$/.exec(s);
  if (!m) return '';
  const raw = m[1];
  if (NOT_TAG[raw] || (raw.length === 3 && !THREE[raw])) return '';
  return ALIAS[raw] || raw;
}
const DUB = { SWE: 'SE', NOR: 'NO', DAN: 'DK', FIN: 'FI', GER: 'DE', FRE: 'FR', FRA: 'FR', SPA: 'ES', ITA: 'IT', POL: 'PL', TUR: 'TR', ARA: 'AR', NL: 'NL' };
export function dubTag(name) {
  const n = String(name || '');
  const m = /\b(swe|nor|dan|fin|ger|fre|fra|spa|ita|pol|tur|ara|nl)\s*-?\s*dub(bed)?\b/i.exec(n);
  if (m) return DUB[m[1].toUpperCase()];
  // "FR DUB", "DUBBED FR", "[FR]", "(DE)" ... (English codes like US/UK are left alone)
  const L2 = 'FR|DE|ES|IT|PT|NL|PL|TR|AR|RU|HI|SE|NO|DK|FI';
  let r = new RegExp('\\b(' + L2 + ')\\s*-?\\s*dub(bed)?\\b', 'i').exec(n) || new RegExp('\\bdub(bed)?\\s*-?\\s*(' + L2 + ')\\b', 'i').exec(n);
  if (r) return (r[1] && r[1].length === 2 ? r[1] : r[2]).toUpperCase();
  r = new RegExp('[\\[(]\\s*(' + L2 + ')\\s*[\\])]').exec(n);   // bracketed code, capitals only
  if (r) return r[1];
  if (/\b(VFF|VFQ|VF|VOSTFR|TRUEFRENCH)\b/.test(n)) return 'FR';
  if (/\b(LATINO|CASTELLANO)\b/i.test(n)) return 'ES';
  if (/\b(DUBLADO|DUBLADA)\b/i.test(n)) return 'PT';
  return '';
}
// ---- language from the words themselves (for Latin-alphabet languages like Portuguese) ----
const WL = {
  EN: 'the of and to in is on for with at from by an my your you me we it this that be are was his her its our their what when how who why all not new man love night day life last first world war story movies kids comedy action series',
  PT: 'de da do das dos em e o os a as um uma para com no na nos nas não nao que por se mais como mas ao pelo pela seu sua meu minha é são filmes filme lançamentos lancamentos dublado dublados legendado legendados nacional nacionais infantil infantis desenhos novelas série séries serie ação acao aventura comédia comedia ficção ficcao animação animacao documentários brasil brasileiro brasileiros',
  ES: 'de la el los las y en un una con por para del al que no es su sus mi lo como más mas películas pelicula peliculas película estrenos castellano doblado doblada subtitulado subtitulada acción comedia infantil animación aventura documentales novelas españa espanol español latinoamérica',
  FR: 'le la les des du de et un une en dans pour sur au aux avec pas qui que ce est mon ma films film nouveautés nouveautes vf vostfr comédie enfants dessins animés anime aventure policier familial france français',
  DE: 'der die das und ein eine den dem des zu mit von für fur auf ist nicht im ich du sie filme film neu kinder komödie komodie abenteuer krimi zeichentrick deutschland deutsch',
  IT: 'il lo la gli le di del della e un una per con non che è in al dei film novità commedia bambini avventura animazione cartoni italia italiano',
  NL: 'de het een en van in op met voor niet is dat nieuw films kinderen komedie nederland nederlands vlaams',
  SE: 'och en ett att det som på med för av är inte jag du barn filmer komedi äventyr svensk svenska tecknat sverige',
  NO: 'og en et at det som på med for av er ikke jeg barn filmer komedie norsk norge',
  DK: 'og en et at det som på med for af er ikke jeg børn film komedie dansk danmark',
  FI: 'ja on ei se että elokuvat lasten suomi suomeksi',
  PL: 'i w z na się nie do to jest filmy dla dzieci komedia polski polska',
  TR: 've bir bu da de ile için filmler çocuk komedi türk türkçe yerli'
};
const WSETS = {};
Object.keys(WL).forEach(l => { const m = {}; WL[l].split(' ').forEach(w => { m[w] = 1; }); WSETS[l] = m; });
const MARKS = [[/[ãõ]/g, { PT: 2 }], [/ç/g, { PT: 1, FR: 1, TR: 1 }], [/ñ/g, { ES: 2 }], [/ß/g, { DE: 2 }], [/[øæ]/g, { NO: 1, DK: 1 }],
  [/å/g, { SE: 1, NO: 1, DK: 1 }], [/[äö]/g, { DE: 1, SE: 1, FI: 1 }], [/ü/g, { DE: 1, TR: 1 }], [/[łśźżąęń]/g, { PL: 2 }],
  [/[ışğ]/g, { TR: 2 }], [/[èàù]/g, { FR: 1, IT: 1 }], [/[ìò]/g, { IT: 1 }]];
function langScores(text) {
  const t = String(text || '').toLowerCase();
  const sc = {};
  const words = t.split(/[^a-zÀ-ɏ]+/);
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!w) continue;
    for (const l in WSETS) if (WSETS[l][w]) sc[l] = (sc[l] || 0) + 1;
  }
  for (let i = 0; i < MARKS.length; i++) {
    const m = t.match(MARKS[i][0]);
    if (m) for (const l in MARKS[i][1]) sc[l] = (sc[l] || 0) + MARKS[i][1][l] * Math.min(m.length, 3);
  }
  return sc;
}
// minScore: how much evidence is needed; returns '' when English or unsure
export function textLang(text, minScore, ratio, margin) {
  const sc = langScores(text);
  let best = '', bs = 0;
  for (const l in sc) if (l !== 'EN' && sc[l] > bs) { bs = sc[l]; best = l; }
  const en = sc.EN || 0;
  return best && bs >= minScore && bs >= en * (ratio || 1) + (margin == null ? 2 : margin) ? best : '';
}

// best guess for one title/channel/category name
export function nameTag(name) {
  return scriptTag(name) || dubTag(name) || langTag(name);
}
// Arabic networks/words written in Latin letters (category names only)
const ARABIC_HINT = /\b(mbc|osn|shahid|rotana|ramadan|ramadhan|aflam|mosalsalat|musalsalat|mousalsalat|khaleeji|khaliji|gulf|egypt\w*|syria\w*|leban\w*|iraq\w*|maghreb|algerie|maroc|tunisie|arabe?)\b/i;
// regions named in a category beat its language tag: "EN - Netflix Asia" is Asian content
const REGIONS = [
  ['KR', /\b(korea|korean|k[\s-]?dramas?|kdramas?)\b/i],
  ['JP', /\b(japan|japanese|j[\s-]?dramas?)\b/i],
  ['CN', /\b(china|chinese|c[\s-]?dramas?|mandarin|cantonese|taiwan\w*|hong\s*kong)\b/i],
  ['TH', /\b(thailand|thai)\b/i],
  ['PH', /\b(philippines?|filipino|pinoy|tagalog)\b/i],
  ['ID', /\b(indonesian?)\b/i],
  ['MY', /\b(malaysian?|malay)\b/i],
  ['VN', /\b(vietnam\w*)\b/i],
  ['IN', /\b(bollywood|tollywood|kollywood|mollywood|india|indian|hindi|desi)\b/i],
  ['PK', /\b(pakistan\w*|lollywood|urdu)\b/i],
  ['AFRICA', /\b(africa|african|nollywood|nigeria\w*|ghana\w*|kenya\w*)\b/i],
  ['TR', /\b(turkey|turkish|dizi|t[uü]rk)\b/i],
  ['LATINO', /\b(latin\s*america\w*|latino|latina|latam|mexican?|telenovelas?|novelas?)\b/i],
  ['ASIA', /\b(asia|asian|south[\s-]?east\s*asia)\b/i]
];
function regionTag(s) {
  for (let i = 0; i < REGIONS.length; i++) if (REGIONS[i][1].test(s)) return REGIONS[i][0];
  return '';
}
function categoryTag(name) {
  const s = String(name || '');
  const w = WORDS.exec(s);
  return regionTag(s) || langTag(s) || dubTag(s) || scriptTag(s) || suffixTag(s) || textLang(s, 1, 1, 1) || (w ? WORD_TAG[w[1].toUpperCase()] || (/^scandinav/i.test(w[1]) ? 'NORDIC' : '') : '') || (ARABIC_HINT.test(s) ? 'AR' : '');
}

export function langTag(name) {
  const s = String(name || '').trim();
  let m = /^[|[(]?\s*(EX-YU|[A-Za-z]{2,3})\s*[|\]):–-]/.exec(s);
  if (m) {
    const raw = m[1].toUpperCase();
    if (NOT_TAG[raw]) return '';
    if (raw.length === 3 && !THREE[raw]) return '';
    if (raw.length === 2 && m[1] !== raw) return ''; // "Tv:" or "Be:" style words, not tags
    return ALIAS[raw] || raw;
  }
  m = /^[|[(]?\s*(ENGLISH|FRENCH|GERMAN|SPANISH|ITALIAN|PORTUGUESE|ARABIC|TURKISH|RUSSIAN|POLISH|DUTCH|HINDI|PUNJABI|URDU|LATINO|CANADA|USA|AFRICA|EXYU|ASIA|SOMALI|TAMIL|TELUGU|MALAYALAM|BANGLA|BENGALI|CARIB)\b/i.exec(s);
  if (m) return ALIAS[m[1].toUpperCase()] || '';
  return '';
}

// Per-title results that only depend on the name (and plot) are worked out once and kept on the
// title itself, so rebuilding the library (start-up, hide/unhide, filters) doesn't redo slow text checks.
// They're saved with the cached library, so the next start-up skips them too.
function memo(it) {
  let m = it._c;
  if (!m || m.n !== it.name) m = it._c = { n: it.name };
  return m;
}
export function keyOf(it) { const m = memo(it); if (m.tk === undefined) m.tk = titleKey(it.name); return m.tk; }
function nameLangOf(it) { const m = memo(it); if (m.nl === undefined) m.nl = scriptTag(it.name) || dubTag(it.name) || ''; return m.nl; }
function itemLangOf(it) { const m = memo(it), pl = (it.plot || '').length; if (m.il === undefined || m.pl !== pl) { m.il = itemLang(it); m.pl = pl; } return m.il; }
function adultNameOf(it) { const m = memo(it); if (m.an === undefined) m.an = isAdult(it.name) ? 1 : 0; return !!m.an; }
function qualityOfItem(it) { const m = memo(it); if (m.q === undefined) m.q = qualityOf(it.name); return m.q; }
function nameTagOf(it) { const m = memo(it); if (m.nt === undefined) m.nt = nameTag(it.name) || ''; return m.nt; }

function groupVersions(list, prefer4k) {
  const groups = {};
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    if (it._hide) continue;
    const k = keyOf(it);
    if (!k) continue;
    (groups[k] = groups[k] || []).push(it);
  }
  Object.keys(groups).forEach(k => {
    let g = groups[k];
    if (g.length < 2) return;
    // different years = different films (remakes): split them
    const byYear = {};
    g.forEach(it => { const y = yearOf(it) || '?'; (byYear[y] = byYear[y] || []).push(it); });
    const years = Object.keys(byYear).filter(y => y !== '?');
    const sets = years.length > 1 ? years.map(y => byYear[y]) : [g]; // undated copies join a single dated group
    sets.forEach(set => {
      if (set.length < 2) return;
      set.forEach(it => { it._q = qualityOfItem(it); it._en = !it._lang || it._lang === '_' || ENGLISH.indexOf(it._lang) >= 0 ? 1 : 0; });
      set.sort((a, b) => (b._en - a._en) || (b._q - a._q)); // English copies first, then best quality
      let main = set[0];
      if (!prefer4k) for (let i = 0; i < set.length; i++) if (set[i]._q < 4 && set[i]._en >= main._en) { main = set[i]; break; }
      if (main._qcat && !prefer4k) for (let i = 0; i < set.length; i++) if (!set[i]._qcat && set[i]._en >= main._en) { main = set[i]; break; }
      main.versions = set;
      set.forEach(it => { if (it !== main) { it._hide = true; it._dupOf = main; } });
      // the main entry borrows missing artwork / info from its versions
      set.forEach(it => {
        if (!main.img && it.img) main.img = it.img;
        if (!main.backdrop && it.backdrop) main.backdrop = it.backdrop;
        if (!main.plot && it.plot) main.plot = it.plot;
      });
    });
  });
}

// read the titles (and descriptions) of a category together: 40 Portuguese titles are easy to spot
function sampleLang(items) {
  const parts = [];
  for (let i = 0; i < Math.min(items.length, 40); i++) parts.push(items[i].name, items[i].plot || '');
  return textLang(parts.join(' . '), 5, 2);
}
// one title on its own: needs clear evidence (several foreign words, or a foreign description)
function itemLang(it) {
  return textLang(it.name, 3, 1) || (it.plot && it.plot.length > 80 ? textLang(it.plot, 5, 1.5) : '');
}

function majorityTag(items) {
  const n = Math.min(items.length, 30);
  if (!n) return '';
  const count = {};
  let best = '', bestN = 0;
  for (let i = 0; i < n; i++) {
    const t = nameTagOf(items[i]);
    if (!t) continue;
    count[t] = (count[t] || 0) + 1;
    if (count[t] > bestN) { bestN = count[t]; best = t; }
  }
  return bestN >= n * 0.6 ? best : '';
}

// Adult categories/titles: hidden unless the user turns them on in Settings
// Only porn goes to the 18+ section. R-rated / mature films and shows stay in the normal rows.
// Section names: clear porn words, or a section called "Adult(s)" whose titles actually look like porn.
const PORN_SECTION = /\b(xxx+|porn\w*|playboy\s*tv|brazzers|redlight|dorcel|private\s*(tv|gold|blue)|hustler\s*tv|penthouse\s*tv|vivid\s*tv|x[\s-]?rated|onlyfans)\b/i;
// a single title only counts when it's unmistakable ("The Hustler", "Hardcore Henry" are films, not porn)
const PORN_TITLE = /\b(xxx+|porn\w*|brazzers|bangbros|onlyfans)\b/i;
const PORN_SIGNAL = /\b(xxx+|porn\w*|sex\w*|milfs?|nude|naked|nsfw|hardcore|fetish\w*|orgy|step\s*(mom|sis\w*|bro\w*)|brazzers|bangbros|onlyfans|camgirls?|threesome|horny|busty|erotica|anal|blowjob\w*|cum\w*|squirt\w*)\b/i;
const ADULT_WORD = /\b(adults?)\b/i;
const NOT_PORN = /\badults?\s*(swim|animation|animated|cartoons?|comedy|comedies|drama|dramas|education|learning|fiction|contemporary|life|world|kids|series|movies?)\b|\b(young|new)\s+adults?\b/i;
// documentaries never count as 18+, whatever the section or provider flag says
const DOCUMENTARY = /\b(documentar\w*|docu\w*|docs?)\b/i;
export function isAdult(name, isCategory) {
  const s = String(name || '');
  if (!isCategory) return PORN_TITLE.test(s);
  if (PORN_SECTION.test(s)) return true;
  if (/^\W*([A-Z]{2,3}\s*[|:\-]\s*)?\+?\s*18\s*\+?\W*$/i.test(s)) return true;   // just "18+"
  return false;
}
// "ADULT" / "Adults Only" sections: only porn if the titles inside look like it (or they're live channels)
function adultByContent(c, type) {
  const s = String(c.name || '');
  if (!ADULT_WORD.test(s) || NOT_PORN.test(s)) return false;
  if (type === 'live') return true;
  const n = Math.min(c.items.length, 60);
  let hits = 0;
  for (let i = 0; i < n; i++) if (PORN_SIGNAL.test(c.items[i].name)) hits++;
  return n > 0 && hits >= Math.max(2, n * 0.15);
}

// ---- quality variants: "Dune", "Dune 4K", "Dune (FHD)" are one title ----
const QUALITY = /(^|[\s\-|:.\[\(])(8k|4320p?|4k|uhd|2160p?|fhd|1080p?|hd|720p?|480p|hdr10\+?|hdr|dolby\s*vision|hevc|h\.?26[45]|x26[45]|atmos|remux|blu-?ray|web-?dl|multi-?(sub|audio)?)(?=$|[\s\-|:.\]\)])[\]\)]?/gi;
export function stripQuality(name) {
  return String(name || '').replace(QUALITY, ' ').replace(/[\s\-|:.\[\(]+$/, '').replace(/^[\s\-|:]+/, '').replace(/\s{2,}/g, ' ').trim() || String(name || '').trim();
}
export function qualityOf(name) {
  const s = String(name || '');
  if (/(^|\W)(8k|4320p?)(\W|$)/i.test(s)) return 5;
  if (/(^|\W)(4k|uhd|2160p?)(\W|$)/i.test(s)) return 4;
  if (/(^|\W)(fhd|1080p?)(\W|$)/i.test(s)) return 3;
  if (/(^|\W)(SD|480p?)(\W|$)/.test(s)) return 1;
  return 2;
}
export const QUALITY_LABEL = { 5: '8K', 4: '4K', 3: 'Full HD', 2: 'HD', 1: 'SD' };
// Key used to spot the same title listed more than once. Ignores provider tags
// ("EN -", "4K-EN |", "NF:"), bracketed extras ("(2021)", "[4K]", "(SweDub)", "[MULTI-SUB]"),
// quality words, dub/sub notes and a trailing year.
const EXTRAS = /\b(swe|nor|dan|fin|ger|fre|fra|spa|ita|pol|tur|ara|eng|nl)?\s*(dub|dubbed|sub|subs|subbed|subtitled)\b|\b(vostfr|vost|vf|multi|dual\s*audio|extended|remastered|uncut|directors?\s*cut|imax)\b/gi;
// categories: only quality words are ignored ("Marvel 4K" = "Marvel", but "EN | Kids" != "FR | Kids")
function catKey(name) {
  let s = stripQuality(name).toLowerCase();
  try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { }
  return s.replace(/[^a-z0-9\u0080-￿]+/g, ' ').trim();
}
export function titleKey(name) {
  let s = String(name || '');
  s = s.replace(/[\[(][^\])]*[\])]/g, ' ');                       // (2021) [4K] (SweDub)
  for (let i = 0; i < 3; i++)                                    // "4K-EN - ", "|EN| ", "NF: "
    s = s.replace(/^\s*[|\[]?\s*[A-Z0-9+]{1,4}(\s*-\s*[A-Z]{2,3})?\s*[|\]:–-]\s*/, '');
  s = stripQuality(s).replace(EXTRAS, ' ');
  s = s.replace(/\s+[-|:]?\s*(19|20)\d\d\s*$/, '');               // trailing year
  s = s.toLowerCase().replace(/&/g, ' and ');
  try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { }
  s = s.replace(/[^a-z0-9\u0080-￿]+/g, ' ').trim();
  return s;
}
export function yearOf(it) {
  if (it.year) return String(it.year);
  const m = /\b(19|20)\d\d\b/.exec(String(it.name || ''));
  return m ? m[0] : '';
}

import { buildGenres } from './genres.js';
// sections named only by picture quality ("4K Movies", "UHD", "8K") are not shown
const QUALITY_CAT = /(^|[^a-z0-9])(4k|8k|uhd|2160p?|4320p?|hdr|dolby\s*vision)([^a-z0-9]|$)/i;

export function buildLibrary(raw, hidden) {
  hidden = hidden || {};
  const hTags = {}, hCats = {};
  (hidden.tags || []).forEach(t => { hTags[t] = 1; });
  (hidden.cats || []).forEach(c => { hCats[c] = 1; });
  const notAdult = {};
  (hidden.notAdult || []).forEach(k => { notAdult[k] = 1; });
  const hItems = {}, hTitles = {};
  (hidden.items || []).forEach(x => { hItems[x.key] = 1; hTitles[x.type + '|' + titleKey(x.name)] = 1; });
  const lib = { live: [], movies: [], series: [], cats: {}, allCats: {}, byKey: new Map(), tags: {}, vod: null };
  const types = [['live', raw.live || [], 'live'], ['movie', raw.movies || [], 'movies'], ['series', raw.series || [], 'series']];
  types.forEach(t => {
    const type = t[0], list = t[1];
    const map = new Map();
    ((raw.cats && raw.cats[type]) || []).forEach(c => map.set(String(c.id), { id: String(c.id), name: c.name, items: [], flagAdult: !!c.adult }));
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      lib.byKey.set(it.key, it);
      const cid = it.cat == null || it.cat === '' ? '_none' : String(it.cat);
      let c = map.get(cid);
      if (!c) { c = { id: cid, name: it.catName || 'Other', items: [] }; map.set(cid, c); }
      it.catName = c.name;
      c.items.push(it);
    }
    let all = Array.from(map.values()).filter(c => c.items.length);
    // merge "Marvel" + "Marvel 4K" (same name apart from quality) into one category
    const byName = {};
    all = all.filter(c => {
      const k = catKey(c.name) || c.name;
      const first = byName[k];
      if (!first) { byName[k] = c; return true; }
      // keep the plainest name, e.g. "Marvel" over "Marvel 4K"
      if (c.name.length < first.name.length && stripQuality(c.name) === c.name) first.name = c.name;
      first.items = first.items.concat(c.items);
      return false;
    });
    all.forEach(c => {
      c.type = type;
      c.tag = categoryTag(c.name) || majorityTag(c.items) || sampleLang(c.items) || '_';
      c.key = type + ':' + c.id;
      c.langOff = !!hTags[c.tag];
      // provider's own adult flag, clear porn words, or an "Adult" section full of porn titles;
      // Settings -> Adult (18+) -> Review lets you mark a section as not adult
      c.adult = !notAdult[type + ':' + c.id] && !DOCUMENTARY.test(c.name) && (c.flagAdult || isAdult(c.name, true) || adultByContent(c, type));
      c.qualityOnly = !hidden.showQuality && QUALITY_CAT.test(c.name);
      c.adultOff = c.adult; // adult never mixes into the normal rows; it has its own PIN-locked section
      c.hidden = c.langOff || c.adultOff || !!hCats[c.key];
      for (let i = 0; i < c.items.length; i++) {
        const it = c.items[i];
        // a title written in another alphabet counts as that language, whatever its category says
        const tag = nameLangOf(it) || (c.tag === '_' || ENGLISH.indexOf(c.tag) >= 0 ? itemLangOf(it) : '') || c.tag;
        const tally = lib.tags[tag] || (lib.tags[tag] = { live: 0, movie: 0, series: 0 });
        tally[type]++;
        it.catName = c.name;
        it._lang = tag;
        const blocked = c.langOff || !!hCats[c.key] || !!hTags[tag] ||
          !!hItems[it.key] || (type !== 'live' && !!hTitles[it.type + '|' + keyOf(it)]);
        const isDoc = DOCUMENTARY.test(String(it.genre || '') + ' ' + it.name);
        const adult = !isDoc && (c.adult || (!notAdult[type + ':' + c.id] && (it.adultFlag || adultNameOf(it))));
        it._adult = adult && !blocked;   // shown in the 18+ section
        it._hide = blocked || adult;
        it._dupOf = null; it.versions = null;
        it._qcat = c.qualityOnly;
      }
    });
    // one entry per movie/series: other qualities become "versions" of it
    if (type !== 'live') groupVersions(list, !!hidden.prefer4k);
    // titles that only exist in a 4K/8K section stay hidden (their HD twins carry the 4K as a version)
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (!it._qcat || it._hide || it._dupOf) continue;
      const hasNormal = it.versions && it.versions.some(v => !v._qcat);
      if (!hasNormal) it._hide = true;
    }
    lib.allCats[type] = all;
    lib.cats[type] = all.filter(c => !c.hidden);
    // drop individually-hidden titles from visible categories
    lib.cats[type] = lib.cats[type].map(c => {
      let any = false;
      for (let i = 0; i < c.items.length; i++) if (c.items[i]._hide) { any = true; break; }
      if (!any) return c;
      const seen = {}, items = [];
      for (let i = 0; i < c.items.length; i++) {
        const it = c.items[i]._dupOf || c.items[i];   // a 4K copy shows as its main version
        if (it._hide || seen[it.key]) continue;
        seen[it.key] = 1;
        items.push(it);
      }
      return Object.assign({}, c, { items: items });
    }).filter(c => c.items.length);
    lib[t[2]] = list.filter(it => !it._hide);
  });
  lib.vod = lib.movies.concat(lib.series);
  lib.genres = { movie: buildGenres(lib.movies, 'movie'), series: buildGenres(lib.series, 'series'), live: buildGenres(lib.live, 'live') };
  // the 18+ section: adult categories as their own rows
  lib.adultRows = [];
  lib.adultItems = [];
  ['movie', 'series', 'live'].forEach(type => {
    const loose = [];
    (lib.allCats[type] || []).forEach(c => {
      const items = c.items.filter(it => it._adult);
      if (!items.length) return;
      if (c.adult) lib.adultRows.push({ name: c.name, items: items, type: type });
      else items.forEach(it => loose.push(it));
      items.forEach(it => lib.adultItems.push(it));
    });
    if (loose.length) lib.adultRows.push({ name: 'More 18+ ' + (type === 'live' ? 'Channels' : type === 'movie' ? 'Movies' : 'Series'), items: loose, type: type });
  });
  return lib;
}
