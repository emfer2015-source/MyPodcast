import http from 'http';
import https from 'https';
import { URL } from 'url';

const PORT = 3001;

function fetchUrl(url) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https') ? https : http;
    lib.get(url, { headers: { 'User-Agent': 'MyPodcastApp/1.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return fetchUrl(res.headers.location).then(resolve).catch(reject);
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ data: Buffer.concat(chunks), contentType: res.headers['content-type'] || '' }));
      res.on('error', reject);
    }).on('error', reject);
  });
}

function parseRSS(xml) {
  const getTag = (str, tag) => {
    const r = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
    const m = str.match(r);
    return m ? m[1].trim().replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1') : '';
  };
  const getAttr = (str, tag, attr) => {
    const r = new RegExp(`<${tag}[^>]*${attr}="([^"]*)"`, 'i');
    const m = str.match(r);
    return m ? m[1] : '';
  };
  const title = getTag(xml, 'title');
  const description = getTag(xml, 'description');
  const imageUrl = getAttr(xml, 'itunes:image', 'href') || getTag(xml, 'url');
  const items = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let match;
  while ((match = itemRegex.exec(xml)) !== null) {
    const item = match[1];
    const encUrl = getAttr(item, 'enclosure', 'url');
    if (!encUrl) continue;
    items.push({
      title: getTag(item, 'title'),
      description: getTag(item, 'description') || getTag(item, 'itunes:summary'),
      pubDate: getTag(item, 'pubDate'),
      duration: getTag(item, 'itunes:duration'),
      audioUrl: encUrl,
      fileSize: parseInt(getAttr(item, 'enclosure', 'length')) || 0
    });
  }
  return { title, description, imageUrl, episodes: items };
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  const url = new URL(req.url, `http://localhost:${PORT}`);

  try {
    if (url.pathname === '/api/feed') {
      const feedUrl = url.searchParams.get('url');
      if (!feedUrl) { res.writeHead(400); return res.end(JSON.stringify({ error: 'URL required' })); }
      const { data } = await fetchUrl(feedUrl);
      const podcast = parseRSS(data.toString('utf-8'));
      podcast.feedUrl = feedUrl;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(podcast));
    }

    if (url.pathname === '/api/search') {
      const q = url.searchParams.get('q');
      if (!q) { res.writeHead(400); return res.end(JSON.stringify({ error: 'Query required' })); }
      const searchUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=podcast&limit=20`;
      const { data } = await fetchUrl(searchUrl);
      const results = JSON.parse(data.toString('utf-8'));
      const podcasts = (results.results || []).map(r => ({
        title: r.collectionName,
        author: r.artistName,
        imageUrl: r.artworkUrl100,
        feedUrl: r.feedUrl,
        genre: r.primaryGenreName
      }));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(podcasts));
    }

    if (url.pathname === '/api/proxy-audio') {
      const audioUrl = url.searchParams.get('url');
      if (!audioUrl) { res.writeHead(400); return res.end('URL required'); }
      const lib = audioUrl.startsWith('https') ? https : http;
      const proxyReq = lib.get(audioUrl, { headers: { 'User-Agent': 'MyPodcastApp/1.0' } }, (proxyRes) => {
        if (proxyRes.statusCode >= 300 && proxyRes.statusCode < 400 && proxyRes.headers.location) {
          res.writeHead(302, { Location: proxyRes.headers.location });
          return res.end();
        }
        res.writeHead(proxyRes.statusCode, {
          'Content-Type': proxyRes.headers['content-type'] || 'audio/mpeg',
          'Content-Length': proxyRes.headers['content-length'] || '',
          'Accept-Ranges': 'bytes'
        });
        proxyRes.pipe(res);
      });
      proxyReq.on('error', () => { res.writeHead(500); res.end('Proxy error'); });
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  } catch (err) {
    console.error('Error:', err.message);
    res.writeHead(500);
    res.end(JSON.stringify({ error: err.message }));
  }
});

server.listen(PORT, () => console.log(`🎙️ MyPodcast API running on http://localhost:${PORT}`));
