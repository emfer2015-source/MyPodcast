// Feed loading shared by FeedDetail and LibraryPage.
// Supports classic RSS podcast feeds and RaiPlay Sound pages (which publish JSON, not RSS).

const RAIPLAYSOUND_ORIGIN = 'https://www.raiplaysound.it';

// Android's WebView blocks http:// images inside the https app page (mixed content).
export function secureUrl(url) {
  if (typeof url !== 'string') return '';
  return url.startsWith('http://') ? 'https://' + url.slice(7) : url;
}

export function isRaiPlaySoundUrl(url) {
  try {
    return new URL(url).hostname.endsWith('raiplaysound.it');
  } catch (_) {
    return false;
  }
}

function raiAbs(path) {
  if (!path) return '';
  if (/^https?:\/\//.test(path)) return secureUrl(path);
  return RAIPLAYSOUND_ORIGIN + (path.startsWith('/') ? '' : '/') + path;
}

// "https://www.raiplaysound.it/programmi/adaltavoce/" -> ".../programmi/adaltavoce.json"
function raiJsonUrl(url) {
  const u = new URL(url);
  let path = u.pathname.replace(/\/+$/, '');
  if (!path.endsWith('.json')) path = path.replace(/\.html$/, '') + '.json';
  return RAIPLAYSOUND_ORIGIN + path;
}

// Canonical page URL (no .json) used as the feed identifier.
function raiPageUrl(pathOrUrl) {
  return raiAbs(pathOrUrl).replace(/\.json$/, '');
}

function raiDate(card) {
  const iso = card.track_info?.date; // "2024-01-08"
  if (iso) return new Date(iso + 'T12:00:00').toUTCString();
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(card.create_date || '');
  return m ? new Date(`${m[3]}-${m[2]}-${m[1]}T12:00:00`).toUTCString() : '';
}

function parseRaiPlaySound(data, feedUrl) {
  const info = data.podcast_info || {};
  const title = data.title || info.title || 'RaiPlay Sound';
  const imageUrl = raiAbs(info.image || '');
  const cards = data.block?.cards || [];

  const episodes = [];
  const collections = [];
  for (const card of cards) {
    const rawAudio = card.downloadable_audio?.url || card.audio?.url;
    const audioUrl = rawAudio ? secureUrl(rawAudio) : '';
    if (audioUrl) {
      episodes.push({
        id: audioUrl,
        title: card.episode_title || card.title || 'Episodio',
        description: card.description || '',
        pubDate: raiDate(card),
        duration: card.audio?.duration || '',
        audioUrl,
        imageUrl: raiAbs(card.image) || imageUrl,
        feedUrl,
      });
    } else if (card.path_id) {
      // A playlist / audiobook: a sub-collection the user can open.
      collections.push({
        title: card.title || '',
        imageUrl: raiAbs(card.image),
        url: raiPageUrl(card.path_id),
      });
    }
  }

  const tabs = (data.tab_menu || [])
    .filter(t => t.path_id)
    .map(t => ({ label: t.label, url: raiPageUrl(t.path_id) }));

  return {
    title,
    description: info.description || '',
    imageUrl,
    episodes,
    collections,
    tabs: tabs.length > 1 ? tabs : [],
    feedUrl,
    source: 'raiplaysound',
  };
}

export function parseRSS(xmlStr, feedUrl) {
  const doc = new DOMParser().parseFromString(xmlStr, 'application/xml');
  const getTag = (parent, tag) => parent.querySelector(tag)?.textContent.trim() || '';

  const channel = doc.querySelector('channel');
  if (!channel) throw new Error('Invalid RSS');

  const title = getTag(channel, 'title');
  const description = getTag(channel, 'description');
  const itunesImage = channel.querySelector('image[href]');
  const imageUrl = secureUrl(
    itunesImage ? itunesImage.getAttribute('href') : (channel.querySelector('image url')?.textContent || '')
  );

  const episodes = Array.from(channel.querySelectorAll('item')).map(item => {
    const audioUrl = item.querySelector('enclosure')?.getAttribute('url') || '';
    const durationEl = item.querySelector('duration') || item.getElementsByTagName('itunes:duration')[0];
    return {
      id: audioUrl, // audioUrl doubles as the id for episodes that are not downloaded
      title: getTag(item, 'title') || 'Episodio',
      description: getTag(item, 'description'),
      pubDate: getTag(item, 'pubDate'),
      duration: durationEl?.textContent.trim() || '',
      audioUrl,
      imageUrl,
      feedUrl,
    };
  }).filter(ep => ep.audioUrl);

  return { title, description, imageUrl, episodes, collections: [], tabs: [], feedUrl, source: 'rss' };
}

export async function loadFeed(feedUrl) {
  if (isRaiPlaySoundUrl(feedUrl)) {
    const res = await fetch(raiJsonUrl(feedUrl));
    if (!res.ok) throw new Error(`RaiPlay Sound HTTP ${res.status}`);
    return parseRaiPlaySound(await res.json(), feedUrl);
  }
  const res = await fetch(feedUrl);
  return parseRSS(await res.text(), feedUrl);
}

export function pubDateTs(ep) {
  const ts = ep?.pubDate ? new Date(ep.pubDate).getTime() : 0;
  return Number.isFinite(ts) ? ts : 0;
}
