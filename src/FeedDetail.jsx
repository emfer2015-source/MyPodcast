import React, { useState, useEffect, useRef } from 'react';
import { IconChevronLeft, IconChevronRight, IconDownload, IconFolder, IconPlay, IconSort } from './Icons.jsx';
import { loadFeed, pubDateTs } from './feeds.js';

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

export default function FeedDetail({
  feedUrl,
  folders,
  onAddEpisode,
  onAddEpisodes,
  autoDownloadFeeds,
  onToggleAutoDownload,
  onAutoDownloadChecked,
  onPlayEpisode,
  onOpenFeed,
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
    setFeed(null);
    loadFeed(feedUrl)
      .then(data => {
        // Audiobooks and RaiPlay playlists read in order (chapter 1 first) unless the user chose otherwise.
        if (!loadFeedPrefs()[feedUrl]?.sortOrder && data.source === 'raiplaysound' && data.tabs.length === 0) {
          setSortOrder('asc');
        }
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
        <span className="podcast-meta">
          {feed.episodes?.length || 0} episodi
          {feed.collections?.length ? ` • ${feed.collections.length} raccolte` : ''}
        </span>

        {sortedEpisodes.length > 0 && (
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
        )}
      </div>

      {feed.tabs?.length > 0 && (
        <div className="action-bar">
          {feed.tabs.map(t => (
            <button
              key={t.url}
              className={`action-btn ${t.url === feedUrl ? 'primary' : ''}`}
              onClick={() => t.url !== feedUrl && onOpenFeed(t.url, { replace: true })}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {feed.collections?.length > 0 && (
        <>
          <h3 className="section-title">Raccolte ({feed.collections.length})</h3>
          {feed.collections.map(c => (
            <div key={c.url} className="card podcast-card" onClick={() => onOpenFeed(c.url)}>
              <div className="podcast-cover">
                {c.imageUrl ? <img src={c.imageUrl} alt={c.title} loading="lazy" /> : '🎧'}
              </div>
              <div className="podcast-info"><h3>{c.title}</h3></div>
              <div className="folder-arrow"><IconChevronRight /></div>
            </div>
          ))}
        </>
      )}

      {sortedEpisodes.length > 0 && (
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
      )}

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
