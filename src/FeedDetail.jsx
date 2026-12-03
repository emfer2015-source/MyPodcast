import React, { useState, useEffect, useRef } from 'react';
import { IconChevronLeft, IconDownload, IconFolder, IconPlay, IconSort } from './Icons.jsx';

const FEED_PREFS_KEY = 'mypodcast_feed_prefs';

function loadFeedPrefs() {
  try {
    return JSON.parse(localStorage.getItem(FEED_PREFS_KEY) || '{}');
  } catch (_) {
    return {};
  }
}

function saveFeedPref(feedUrl, key, value) {
  const prefs = loadFeedPrefs();
  localStorage.setItem(FEED_PREFS_KEY, JSON.stringify({
    ...prefs,
    [feedUrl]: {
      ...(prefs[feedUrl] || {}),
      [key]: value,
    },
  }));
}

function pubDateTs(ep) {
  const ts = ep?.pubDate ? new Date(ep.pubDate).getTime() : 0;
  return Number.isFinite(ts) ? ts : 0;
}

function parseRSS(xmlStr, feedUrl) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlStr, 'application/xml');
  const getTag = (parent, tag) => {
    const el = parent.querySelector(tag);
    if (!el) return '';
    return el.textContent.trim();
  };
  
  const channel = doc.querySelector('channel');
  if (!channel) throw new Error('Invalid RSS');

  const title = getTag(channel, 'title');
  const description = getTag(channel, 'description');
  let imageUrl = '';
  const itunesImage = channel.querySelector('image[href]');
  if (itunesImage) imageUrl = itunesImage.getAttribute('href');
  else {
    const imgEl = channel.querySelector('image url');
    if (imgEl) imageUrl = imgEl.textContent;
  }

  const items = Array.from(channel.querySelectorAll('item')).map(item => {
    const enclosure = item.querySelector('enclosure');
    const audioUrl = enclosure ? enclosure.getAttribute('url') : '';
    const durationEl = item.querySelector('duration');
    const itunesDuration = item.getElementsByTagName('itunes:duration')[0];
    const duration = durationEl ? durationEl.textContent : (itunesDuration ? itunesDuration.textContent : '');
    
    return {
      id: audioUrl, // Use audioUrl as ID for non-downloaded episodes
      title: getTag(item, 'title'),
      description: getTag(item, 'description'),
      pubDate: getTag(item, 'pubDate'),
      duration: duration,
      audioUrl: audioUrl,
      imageUrl: imageUrl, // Add imageUrl to each episode
      feedUrl,
    };
  }).filter(i => i.audioUrl);

  return { title, description, imageUrl, episodes: items, feedUrl };
}

export default function FeedDetail({
  feedUrl,
  folders,
  onAddEpisode,
  onAddEpisodes,
  autoDownloadFeeds,
  onToggleAutoDownload,
  onAutoDownloadChecked,
  onPlayEpisode,
  onBack,
  showToast,
}) {
  const [feed, setFeed] = useState(null);
  const [loading, setLoading] = useState(true);
  const [downloadSelection, setDownloadSelection] = useState(null);
  const [sortOrder, setSortOrder] = useState('desc');
  const autoSyncedFeedRef = useRef(null);

  useEffect(() => {
    if (!feedUrl) return;
    setLoading(true);
    setSortOrder(loadFeedPrefs()[feedUrl]?.sortOrder || 'desc');
    fetch(feedUrl)
      .then(r => r.text())
      .then(xmlStr => {
        const data = parseRSS(xmlStr, feedUrl);
        setFeed(data);
        autoSyncedFeedRef.current = null;
        setLoading(false);
      })
      .catch((e) => { 
        console.error(e);
        showToast('Errore nel caricamento del feed'); 
        setLoading(false); 
      });
  }, [feedUrl]);

  const handleDownload = (episode) => {
    if (folders.length === 0) {
      showToast('Crea prima una cartella nella Libreria');
      return;
    }
    if (folders.length === 1) {
      onAddEpisode(folders[0].id, { ...episode, podcastTitle: feed?.title || '' });
    } else {
      setDownloadSelection({ type: 'single', episode });
    }
  };

  const handleDownloadAll = (episodeList) => {
    if (folders.length === 0) {
      showToast('Crea prima una cartella nella Libreria');
      return;
    }

    const episodesToDownload = episodeList.map(ep => ({ ...ep, podcastTitle: feed?.title || '' }));
    if (folders.length === 1) {
      onAddEpisodes(folders[0].id, episodesToDownload);
    } else {
      setDownloadSelection({ type: 'all', episodes: episodesToDownload });
    }
  };

  const handleToggleAutoDownload = () => {
    if (!feed?.feedUrl) return;
    const active = autoDownloadFeeds?.[feed.feedUrl];
    if (active) {
      onToggleAutoDownload(feed.feedUrl, active.folderId, feed.title);
      return;
    }
    if (folders.length === 0) {
      showToast('Crea prima una cartella nella Libreria');
      return;
    }
    if (folders.length === 1) {
      onToggleAutoDownload(feed.feedUrl, folders[0].id, feed.title);
    } else {
      setDownloadSelection({ type: 'auto' });
    }
  };

  const confirmFolder = (folderId) => {
    if (downloadSelection?.type === 'all') {
      onAddEpisodes(folderId, downloadSelection.episodes);
    } else if (downloadSelection?.type === 'auto') {
      onToggleAutoDownload(feed.feedUrl, folderId, feed.title);
    } else if (downloadSelection?.episode) {
      onAddEpisode(folderId, { ...downloadSelection.episode, podcastTitle: feed?.title || '' });
    }
    setDownloadSelection(null);
  };

  useEffect(() => {
    if (!feed || !autoDownloadFeeds?.[feed.feedUrl]) return;
    if (autoSyncedFeedRef.current === feed.feedUrl) return;

    const target = autoDownloadFeeds[feed.feedUrl];
    if (!folders.some(folder => folder.id === target.folderId)) return;

    autoSyncedFeedRef.current = feed.feedUrl;

    // Only episodes published after the last check (or after auto-download was switched on);
    // never the whole back catalogue.
    const baseline = target.lastPubDate || target.enabledAt || Date.now();
    let latest = 0;
    const episodesToDownload = (feed.episodes || [])
      .filter(ep => {
        const ts = pubDateTs(ep);
        if (ts > latest) latest = ts;
        return ts > baseline;
      })
      .map(ep => ({ ...ep, podcastTitle: feed.title || '' }));

    onAutoDownloadChecked?.(feed.feedUrl, latest);
    if (episodesToDownload.length > 0) {
      onAddEpisodes(target.folderId, episodesToDownload);
    }
  }, [feed, autoDownloadFeeds, folders, onAddEpisodes, onAutoDownloadChecked]);

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '80px' }}>
        <div className="spinner" />
      </div>
    );
  }

  if (!feed) return null;

  const sortedEpisodes = [...(feed.episodes || [])].sort((a, b) => {
    const dateA = a.pubDate ? new Date(a.pubDate).getTime() : 0;
    const dateB = b.pubDate ? new Date(b.pubDate).getTime() : 0;
    return sortOrder === 'desc' ? dateB - dateA : dateA - dateB;
  });
  const autoDownloadActive = !!autoDownloadFeeds?.[feed.feedUrl];

  return (
    <div>
      <button className="action-btn" onClick={onBack} id="feed-back" style={{ marginBottom: 16 }}>
        <IconChevronLeft /> Indietro
      </button>

      <div className="card" style={{ textAlign: 'center', padding: 20 }}>
        {feed.imageUrl && (
          <img
            src={feed.imageUrl}
            alt={feed.title}
            style={{ width: 100, height: 100, borderRadius: 16, marginBottom: 12, objectFit: 'cover' }}
          />
        )}
        <h2 style={{ fontSize: 18, marginBottom: 6 }}>{feed.title}</h2>
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', maxHeight: 60, overflow: 'hidden' }}>
          {feed.description}
        </p>
        <span className="podcast-meta">{feed.episodes?.length || 0} episodi</span>
        
        <div style={{ marginTop: 16 }}>
          <button
            className="action-btn"
            onClick={() => handleDownloadAll(sortedEpisodes)}
            disabled={!sortedEpisodes.length}
          >
            <IconDownload /> Scarica tutti
          </button>
          <button
            className={`action-btn ${autoDownloadActive ? 'primary' : ''}`}
            onClick={handleToggleAutoDownload}
            disabled={!sortedEpisodes.length}
            style={{ marginLeft: 8 }}
          >
            <IconFolder /> {autoDownloadActive ? 'Auto attivo' : 'Auto download'}
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h3 className="section-title">Episodi</h3>
        <button 
          className="action-btn" 
          onClick={() => {
            const nextSort = sortOrder === 'desc' ? 'asc' : 'desc';
            setSortOrder(nextSort);
            saveFeedPref(feedUrl, 'sortOrder', nextSort);
          }}
          style={{ padding: '4px 12px', fontSize: 13 }}
        >
          <IconSort /> {sortOrder === 'desc' ? 'Recenti' : 'Meno recenti'}
        </button>
      </div>

      {sortedEpisodes.map((ep, i) => (
        <div key={i} className="episode-item" id={`feed-ep-${i}`}>
          <div className="episode-info">
            <h4>{ep.title}</h4>
            <span>
              {ep.pubDate ? new Date(ep.pubDate).toLocaleDateString('it-IT') : ''}
              {ep.duration ? ` • ${ep.duration}` : ''}
            </span>
          </div>
          <div className="episode-actions">
            <button 
              className="icon-btn accent" 
              onClick={() => onPlayEpisode({ ...ep, podcastTitle: feed.title }, sortedEpisodes, i)} 
              title="Riproduci"
            >
              <IconPlay />
            </button>
            <button className="icon-btn" onClick={() => handleDownload(ep)} title="Aggiungi alla libreria">
              <IconDownload />
            </button>
          </div>
        </div>
      ))}

      {/* Folder selection modal */}
      {downloadSelection && (
        <div className="modal-overlay" onClick={() => setDownloadSelection(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Scegli Cartella</h2>
              <button className="icon-btn" onClick={() => setDownloadSelection(null)}>✕</button>
            </div>
            <div className="modal-body">
              {downloadSelection.type === 'all' && (
                <p style={{ margin: '0 0 12px', color: 'var(--text-secondary)', fontSize: 13 }}>
                  Verranno scaricati {downloadSelection.episodes.length} episodi non ancora presenti.
                </p>
              )}
              {downloadSelection.type === 'auto' && (
                <p style={{ margin: '0 0 12px', color: 'var(--text-secondary)', fontSize: 13 }}>
                  I nuovi episodi verranno scaricati quando apri questo canale.
                </p>
              )}
              {folders.map(f => (
                <div
                  key={f.id}
                  className="folder-card"
                  onClick={() => confirmFolder(f.id)}
                  id={`select-folder-${f.id}`}
                >
                  <div className="folder-icon"><IconFolder /></div>
                  <div className="folder-info"><h3>{f.name}</h3></div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
