import React, { useEffect, useState } from 'react';
import {
  IconFolder, IconFolderPlus, IconTrash, IconPlayCircle, IconChevronLeft,
  IconChevronRight, IconSelectAll, IconPlay, IconX, IconMove, IconPlus, IconSort, IconDownload
} from './Icons.jsx';

export default function LibraryPage({
  folders, episodes, currentEpisode,
  addFolder, deleteFolder, renameFolder,
  deleteEpisodes, moveEpisode, playEpisode,
  folderPrefs, setFolderPreference, addEpisodesToFolder, showToast, allFolders
}) {
  const [activeFolder, setActiveFolder] = useState(null);
  const [selectedEps, setSelectedEps] = useState(new Set());
  const [selectMode, setSelectMode] = useState(false);
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [showMoveModal, setShowMoveModal] = useState(null); // episodeId to move
  const [episodeSort, setEpisodeSort] = useState('desc'); // 'desc' or 'asc'
  const [episodeFilter, setEpisodeFilter] = useState('all'); // 'all', 'downloaded', 'remote'
  const [folderSort, setFolderSort] = useState('newest'); // 'newest' or 'name'

  const folderEpisodes = activeFolder ? (episodes[activeFolder.id] || []) : [];

  useEffect(() => {
    if (!activeFolder) return;
    const prefs = folderPrefs?.[activeFolder.id] || {};
    setEpisodeSort(prefs.episodeSort || 'desc');
    setEpisodeFilter(prefs.episodeFilter || 'all');
  }, [activeFolder, folderPrefs]);

  const updateFolderPref = (key, value) => {
    if (!activeFolder) return;
    setFolderPreference(activeFolder.id, key, value);
  };
  
  const episodeDate = (ep) =>
    ep.pubDate ? new Date(ep.pubDate).getTime() : (ep.addedAt || 0);

  const filteredEpisodes = folderEpisodes.filter(ep => {
    if (episodeFilter === 'downloaded') return !!ep.localPath && !ep.isDownloading;
    if (episodeFilter === 'remote') return !ep.localPath || ep.isDownloading;
    return true;
  });

  const sortedEpisodes = [...filteredEpisodes].sort((a, b) => {
    const dateA = episodeDate(a);
    const dateB = episodeDate(b);
    return episodeSort === 'desc' ? dateB - dateA : dateA - dateB;
  });

  const getLatestEpDate = (folderId) => {
    const eps = episodes[folderId] || [];
    if (eps.length === 0) return 0;
    return Math.max(...eps.map(e => e.pubDate ? new Date(e.pubDate).getTime() : 0));
  };

  const sortedFolders = [...folders].sort((a, b) => {
    if (folderSort === 'name') {
      return a.name.localeCompare(b.name);
    } else {
      return getLatestEpDate(b.id) - getLatestEpDate(a.id);
    }
  });
  
  const parseDurationStr = (dur) => {
    if (!dur) return 0;
    if (dur.includes(':')) {
      const parts = dur.split(':').reverse();
      let secs = 0;
      if (parts[0]) secs += parseInt(parts[0]) || 0;
      if (parts[1]) secs += (parseInt(parts[1]) || 0) * 60;
      if (parts[2]) secs += (parseInt(parts[2]) || 0) * 3600;
      return secs;
    }
    return parseInt(dur) || 0;
  };

  const getFolderDuration = (folderId) => {
    const eps = episodes[folderId] || [];
    const totalSecs = eps.reduce((acc, ep) => acc + parseDurationStr(ep.duration), 0);
    if (totalSecs === 0) return '';
    const h = Math.floor(totalSecs / 3600);
    const m = Math.floor((totalSecs % 3600) / 60);
    if (h > 0) return ` • ${h}h ${m}m`;
    return ` • ${m}m`;
  };

  const toggleSelect = (id) => {
    setSelectedEps(prev => {
      const s = new Set(prev);
      s.has(id) ? s.delete(id) : s.add(id);
      return s;
    });
  };

  const selectAll = () => {
    if (selectedEps.size === folderEpisodes.length) {
      setSelectedEps(new Set());
    } else {
      setSelectedEps(new Set(folderEpisodes.map(e => e.id)));
    }
  };

  const handleDeleteSelected = () => {
    if (selectedEps.size === 0) return;
    deleteEpisodes(activeFolder.id, [...selectedEps]);
    setSelectedEps(new Set());
    setSelectMode(false);
  };

  const handleCreateFolder = () => {
    if (!newFolderName.trim()) return;
    addFolder(newFolderName.trim());
    setNewFolderName('');
    setShowNewFolder(false);
  };

  const handleMove = (targetFolderId) => {
    if (showMoveModal) {
      moveEpisode(activeFolder.id, targetFolderId, showMoveModal);
      setShowMoveModal(null);
    }
  };

  const handlePlayEpisode = (ep, idx) => {
    playEpisode(ep, sortedEpisodes, idx);
  };

  const parseFeedEpisodes = (xmlStr, feedUrl, podcastTitle) => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlStr, 'application/xml');
    const channel = doc.querySelector('channel');
    if (!channel) return [];
    const imageEl = channel.querySelector('image[href]');
    const fallbackImage = channel.querySelector('image url');
    const imageUrl = imageEl?.getAttribute('href') || fallbackImage?.textContent || '';

    return Array.from(channel.querySelectorAll('item')).map(item => {
      const enclosure = item.querySelector('enclosure');
      const audioUrl = enclosure ? enclosure.getAttribute('url') : '';
      const durationEl = item.querySelector('duration') || item.getElementsByTagName('itunes:duration')[0];
      return {
        id: audioUrl,
        title: item.querySelector('title')?.textContent?.trim() || 'Episodio',
        description: item.querySelector('description')?.textContent?.trim() || '',
        pubDate: item.querySelector('pubDate')?.textContent?.trim() || '',
        duration: durationEl?.textContent?.trim() || '',
        audioUrl,
        imageUrl,
        feedUrl,
        podcastTitle,
      };
    }).filter(ep => ep.audioUrl);
  };

  const handleUpdateFolder = async () => {
    const pubTs = (ep) => {
      const ts = ep?.pubDate ? new Date(ep.pubDate).getTime() : 0;
      return Number.isFinite(ts) ? ts : 0;
    };

    // For each feed remember the newest episode already in the folder: only later ones are new.
    const feedGroups = new Map();
    folderEpisodes.forEach(ep => {
      if (!ep.feedUrl) return;
      const group = feedGroups.get(ep.feedUrl) || { title: ep.podcastTitle || '', latest: 0 };
      group.latest = Math.max(group.latest, pubTs(ep));
      feedGroups.set(ep.feedUrl, group);
    });

    if (feedGroups.size === 0) {
      showToast('Nessun feed salvato per questa cartella');
      return;
    }

    showToast('Controllo nuovi episodi...');
    let allEpisodes = [];
    for (const [url, { title, latest }] of feedGroups.entries()) {
      try {
        const response = await fetch(url);
        const xml = await response.text();
        const fresh = parseFeedEpisodes(xml, url, title).filter(ep => pubTs(ep) > latest);
        allEpisodes = allEpisodes.concat(fresh);
      } catch (err) {
        console.error('Folder update error:', err);
      }
    }

    if (allEpisodes.length === 0) {
      showToast('Nessun nuovo episodio trovato');
      return;
    }
    addEpisodesToFolder(activeFolder.id, allEpisodes);
  };

  // FOLDER LIST VIEW
  if (!activeFolder) {
    return (
      <div>
        <div className="action-bar">
          <button className="action-btn primary" onClick={() => setShowNewFolder(true)} id="new-folder-btn">
            <IconFolderPlus /> Nuova Cartella
          </button>
          <button className="action-btn" onClick={() => setFolderSort(folderSort === 'newest' ? 'name' : 'newest')} title="Cambia ordinamento">
            <IconSort /> {folderSort === 'newest' ? 'Recenti' : 'Nome'}
          </button>
        </div>

        {folders.length === 0 && (
          <div className="empty-state">
            <IconFolder />
            <h3>Nessuna Cartella</h3>
            <p>Crea una cartella per organizzare i tuoi podcast per tipologia</p>
          </div>
        )}

        {sortedFolders.map(f => (
          <div key={f.id} className="folder-card" id={`folder-${f.id}`}>
            <div className="folder-icon" onClick={() => setActiveFolder(f)}>
              <IconFolder />
            </div>
            <div className="folder-info" onClick={() => setActiveFolder(f)}>
              <h3>{f.name}</h3>
              <span>{(episodes[f.id] || []).length} episodi{getFolderDuration(f.id)}</span>
            </div>
            <button
              className="icon-btn"
              onClick={() => { if (confirm(`Eliminare la cartella "${f.name}"?`)) deleteFolder(f.id); }}
              title="Elimina cartella"
            >
              <IconTrash />
            </button>
            <div className="folder-arrow" onClick={() => setActiveFolder(f)}>
              <IconChevronRight />
            </div>
          </div>
        ))}

        {/* New folder modal */}
        {showNewFolder && (
          <div className="modal-overlay" onClick={() => setShowNewFolder(false)}>
            <div className="modal" onClick={e => e.stopPropagation()}>
              <div className="modal-header">
                <h2>Nuova Cartella</h2>
                <button className="icon-btn" onClick={() => setShowNewFolder(false)}><IconX /></button>
              </div>
              <div className="modal-body">
                <div className="input-group">
                  <label>Nome della cartella</label>
                  <input
                    className="input-field"
                    type="text"
                    placeholder="es. Montemafno, True Crime..."
                    value={newFolderName}
                    onChange={e => setNewFolderName(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleCreateFolder()}
                    autoFocus
                    id="folder-name-input"
                  />
                </div>
                <button className="action-btn primary" onClick={handleCreateFolder} style={{ width: '100%', justifyContent: 'center' }} id="create-folder-confirm">
                  <IconPlus /> Crea Cartella
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // FOLDER DETAIL VIEW (Episodes)
  return (
    <div>
      <button className="action-btn" onClick={() => { setActiveFolder(null); setSelectMode(false); setSelectedEps(new Set()); }} id="back-to-folders">
        <IconChevronLeft /> Cartelle
      </button>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '16px 0 12px' }}>
        <h2 style={{ fontSize: 20, fontWeight: 700 }}>{activeFolder.name}</h2>
        <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{folderEpisodes.length} episodi{getFolderDuration(activeFolder.id)}</span>
      </div>

      <div className="action-bar">
        {folderEpisodes.length > 0 && (
          <>
            <button
              className="action-btn primary"
              onClick={() => {
                if (sortedEpisodes.length > 0) {
                  playEpisode(sortedEpisodes[0], sortedEpisodes, 0);
                  showToast('Riproduzione continua avviata');
                }
              }}
              title="Riproduci tutti gli episodi della cartella in sequenza"
              id="play-all-folder-btn"
            >
              <IconPlay /> Riproduci tutti
            </button>
            <button className="action-btn" onClick={handleUpdateFolder} title="Scarica nuovi episodi dai canali salvati">
              <IconDownload /> Aggiorna
            </button>
            <button className="action-btn" onClick={() => { setSelectMode(!selectMode); setSelectedEps(new Set()); }} id="select-mode-btn">
              <IconSelectAll /> {selectMode ? 'Annulla' : 'Seleziona'}
            </button>
            <button
              className="action-btn"
              onClick={() => {
                const nextSort = episodeSort === 'desc' ? 'asc' : 'desc';
                setEpisodeSort(nextSort);
                updateFolderPref('episodeSort', nextSort);
              }}
              title="Cambia ordine data"
            >
              <IconSort /> {episodeSort === 'desc' ? 'Più recenti' : 'Meno recenti'}
            </button>
            <button
              className="action-btn"
              onClick={() => {
                const nextFilter = episodeFilter === 'all' ? 'downloaded' : episodeFilter === 'downloaded' ? 'remote' : 'all';
                setEpisodeFilter(nextFilter);
                updateFolderPref('episodeFilter', nextFilter);
              }}
              title="Filtra episodi"
            >
              <IconDownload /> {episodeFilter === 'all' ? 'Tutti' : episodeFilter === 'downloaded' ? 'Scaricati' : 'Da scaricare'}
            </button>
          </>
        )}
      </div>

      {selectMode && selectedEps.size > 0 && (
        <div className="action-bar">
          <button className="action-btn" onClick={selectAll} id="select-all-btn">
            <IconSelectAll /> {selectedEps.size === folderEpisodes.length ? 'Deseleziona' : 'Seleziona'} Tutti
          </button>
          <button className="action-btn danger" onClick={handleDeleteSelected} id="delete-selected-btn">
            <IconTrash /> Elimina ({selectedEps.size})
          </button>
        </div>
      )}

      {folderEpisodes.length === 0 && (
        <div className="empty-state">
          <IconPlayCircle />
          <h3>Cartella Vuota</h3>
          <p>Cerca un podcast e aggiungi gli episodi qui</p>
        </div>
      )}

      {sortedEpisodes.map((ep, idx) => (
        <div
          key={ep.id}
          className={`episode-item ${currentEpisode?.id === ep.id ? 'playing' : ''} ${selectedEps.has(ep.id) ? 'selected' : ''}`}
          id={`episode-${ep.id}`}
        >
          {selectMode && (
            <div
              className={`episode-checkbox ${selectedEps.has(ep.id) ? 'checked' : ''}`}
              onClick={() => toggleSelect(ep.id)}
            >
              {selectedEps.has(ep.id) && '✓'}
            </div>
          )}
          <div className="episode-info" onClick={() => selectMode ? toggleSelect(ep.id) : handlePlayEpisode(ep, idx)}>
            <h4>{ep.title}</h4>
            <span>
              {ep.pubDate ? new Date(ep.pubDate).toLocaleDateString('it-IT') : ''}
              {ep.duration ? ` • ${ep.duration}` : ''}
              {ep.podcastTitle ? ` • ${ep.podcastTitle}` : ''}
            </span>
            <div className="episode-badges">
              {ep.isDownloading && <span className="badge downloading">Download...</span>}
              {ep.localPath && !ep.isDownloading && <span className="badge done">Offline</span>}
            </div>
          </div>
          {!selectMode && (
            <div className="episode-actions">
              <button className="icon-btn" onClick={() => setShowMoveModal(ep.id)} title="Sposta"><IconMove /></button>
              <button
                className="icon-btn danger"
                onClick={() => { if (confirm('Eliminare questo episodio?')) deleteEpisodes(activeFolder.id, [ep.id]); }}
                title="Elimina"
              ><IconTrash /></button>
              <button className="icon-btn accent" onClick={() => handlePlayEpisode(ep, idx)} title="Riproduci"><IconPlay /></button>
            </div>
          )}
        </div>
      ))}

      {/* Move modal */}
      {showMoveModal && (
        <div className="modal-overlay" onClick={() => setShowMoveModal(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Sposta in...</h2>
              <button className="icon-btn" onClick={() => setShowMoveModal(null)}><IconX /></button>
            </div>
            <div className="modal-body">
              {folders.filter(f => f.id !== activeFolder.id).map(f => (
                <div key={f.id} className="folder-card" onClick={() => handleMove(f.id)} id={`move-to-${f.id}`}>
                  <div className="folder-icon"><IconFolder /></div>
                  <div className="folder-info"><h3>{f.name}</h3><span>{(episodes[f.id] || []).length} episodi</span></div>
                </div>
              ))}
              {folders.filter(f => f.id !== activeFolder.id).length === 0 && (
                <p style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 20 }}>Nessuna altra cartella disponibile</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
