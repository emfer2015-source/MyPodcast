import { useState, useEffect, useCallback, useRef } from 'react';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { useAudioPlayer } from './useAudioPlayer';

const STORAGE_KEY = 'mypodcast_data';
const AUDIO_EXTENSIONS = new Set(['mp3', 'm4a', 'aac', 'wav', 'ogg', 'opus', 'flac']);

function getAudioExtension(url) {
  try {
    const pathname = new URL(url).pathname;
    const ext = pathname.split('.').pop()?.toLowerCase() || '';
    return AUDIO_EXTENSIONS.has(ext) ? ext : 'mp3';
  } catch (_) {
    return 'mp3';
  }
}

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) { console.error('Load error:', e); }
  return {
    folders: [],
    episodes: {},
    positions: {},
    searchQuery: '',
    searchResults: [],
    searchLoading: false,
    folderPrefs: {},
    autoDownloadFeeds: {},
  };
}

function saveData(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (e) { console.error('Save error:', e); }
}

export function useStore() {
  // Load saved data synchronously on first render. Loading it in an effect let the save
  // effect overwrite storage with the empty initial state first (data loss in StrictMode).
  const [initialData] = useState(loadData);
  const [folders, setFolders] = useState(() => initialData.folders || []);
  const [episodes, setEpisodes] = useState(() => initialData.episodes || {});
  const [currentEpisode, setCurrentEpisode] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playlist, setPlaylist] = useState([]);
  const [playlistIndex, setPlaylistIndex] = useState(-1);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [positions, setPositions] = useState(() => initialData.positions || {});
  const [toast, setToast] = useState(null);
  const [downloadQueue, setDownloadQueue] = useState(null);
  const [folderPrefs, setFolderPrefs] = useState(() => initialData.folderPrefs || {});
  const [autoDownloadFeeds, setAutoDownloadFeeds] = useState(() => initialData.autoDownloadFeeds || {});
  // Search related state
  const [searchQuery, setSearchQuery] = useState(() => initialData.searchQuery || '');
  const [searchResults, setSearchResults] = useState(() => initialData.searchResults || []);
  const [searchLoading, setSearchLoading] = useState(false);

  const showToastRef = useRef(null);
  const positionsLoadedRef = useRef(false);
  const foldersRef = useRef(initialData.folders || []);
  const downloadQueueFolderRef = useRef(null);
  const cancelDownloadsRef = useRef(false);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  }, []);
  useEffect(() => { showToastRef.current = showToast; }, [showToast]);
  useEffect(() => { foldersRef.current = folders; }, [folders]);

  // A download can finish after its folder was deleted: drop the file instead of orphaning it.
  const folderStillExists = (folderId, fileName) => {
    if (foldersRef.current.some(f => f.id === folderId)) return true;
    Filesystem.deleteFile({ path: fileName, directory: Directory.Data }).catch(() => {});
    return false;
  };

  // Seed the player's resume positions once (positionsRef comes from useAudioPlayer below;
  // effects run after render, so it is initialised by then).
  useEffect(() => {
    if (positionsLoadedRef.current) return;
    positionsRef.current = { ...(initialData.positions || {}) };
    positionsLoadedRef.current = true;
  }, [initialData]);

  useEffect(() => {
    saveData({ folders, episodes, positions, searchQuery, searchResults, folderPrefs, autoDownloadFeeds });
  }, [folders, episodes, positions, searchQuery, searchResults, folderPrefs, autoDownloadFeeds]);

  // ---------------------------------------------------------------------------
  // Initialise custom audio hook – abstracts all Audio element handling
  // ---------------------------------------------------------------------------
  const {
    playlistRef,
    playlistIdxRef,
    positionsRef,
    getAudio,
    playByIndex,
    togglePlay: hookTogglePlay,
    seekTo: hookSeekTo,
    skip: hookSkip,
    setPlaybackRate: hookSetPlaybackRate,
    reset: hookReset,
  } = useAudioPlayer({
    onTimeUpdate: setProgress,
    onDurationChange: setDuration,
    onPlaylistEnd: () => {
      setIsPlaying(false);
      showToast('Playlist terminata');
    },
    onEpisodeChange: (ep) => {
      setCurrentEpisode(ep);
      setPlaylistIndex(playlistIdxRef.current);
      setPlaylist(playlistRef.current);
    },
    onPause: () => setIsPlaying(false),
    onPlay: () => setIsPlaying(true),
  });

  // ---------------------------------------------------------------------------
  // Resume positions: the player writes into positionsRef; mirror it into state
  // (which is persisted) and seed it from storage on startup.
  // ---------------------------------------------------------------------------
  const syncPositions = useCallback(() => {
    if (!positionsLoadedRef.current) return;
    setPositions(prev => {
      const next = positionsRef.current;
      const prevKeys = Object.keys(prev);
      const nextKeys = Object.keys(next);
      if (prevKeys.length === nextKeys.length &&
          nextKeys.every(k => Math.floor(prev[k]) === Math.floor(next[k]))) {
        return prev;
      }
      return { ...next };
    });
  }, [positionsRef]);

  useEffect(() => {
    const timer = setInterval(syncPositions, 5000);
    const onHide = () => { if (document.visibilityState !== 'visible') syncPositions(); };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [syncPositions]);

  useEffect(() => {
    if (!isPlaying) syncPositions();
  }, [isPlaying, currentEpisode, syncPositions]);

  // Handle App State Changes (Resuming after calls or background)
  useEffect(() => {
    const handler = App.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) return;
      const audio = getAudio();
      if (!audio?.src) return;

      const atEnd =
        audio.ended ||
        (audio.duration && Number.isFinite(audio.duration) && audio.currentTime >= audio.duration - 0.5);

      const nextIdx = playlistIdxRef.current + 1;
      if (atEnd && nextIdx < playlistRef.current.length) {
        playByIndex(nextIdx, { autoAdvance: true });
        return;
      }

      if (currentEpisode && audio.paused && isPlaying) {
        audio.play().catch(e => console.error('Auto-resume failed:', e));
      }
    });
    return () => {
      handler.then(h => h.remove());
    };
  }, [getAudio, currentEpisode, isPlaying, playByIndex]);

  // ---------------------------------------------------------------------------
  // Search functionality
  // ---------------------------------------------------------------------------
  const searchPodcasts = useCallback(async () => {
    if (!searchQuery.trim()) return;
    setSearchLoading(true);
    try {
      if (searchQuery.startsWith('http')) {
        setSearchResults([]);
        setSearchLoading(false);
        return;
      }

      const query = searchQuery.trim();
      
      // Parallel fetches from multiple sources
      const [itunesIT, itunesGlobal, gpodder] = await Promise.allSettled([
        // 1. iTunes Italy (Priority for Italian results)
        fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=podcast&limit=100&country=IT`),
        // 2. iTunes Global
        fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=podcast&limit=100`),
        // 3. gPodder (Open directory)
        fetch(`https://gpodder.net/search.json?q=${encodeURIComponent(query)}`)
      ]);

      let results = [];

      // Process iTunes IT
      if (itunesIT.status === 'fulfilled') {
        const data = await itunesIT.value.json();
        results = results.concat((data.results || []).map(r => ({
          title: r.collectionName,
          author: r.artistName,
          imageUrl: r.artworkUrl100,
          feedUrl: r.feedUrl,
          genre: r.primaryGenreName,
          source: 'itunes'
        })));
      }

      // Process iTunes Global
      if (itunesGlobal.status === 'fulfilled') {
        const data = await itunesGlobal.value.json();
        results = results.concat((data.results || []).map(r => ({
          title: r.collectionName,
          author: r.artistName,
          imageUrl: r.artworkUrl100,
          feedUrl: r.feedUrl,
          genre: r.primaryGenreName,
          source: 'itunes'
        })));
      }

      // Process gPodder
      if (gpodder.status === 'fulfilled') {
        try {
          const data = await gpodder.value.json();
          results = results.concat((data || []).map(r => ({
            title: r.title,
            author: r.author || 'Unknown',
            imageUrl: r.logo_url,
            feedUrl: r.url,
            genre: '',
            source: 'gpodder'
          })));
        } catch (e) { console.warn('gPodder parse error', e); }
      }

      // Deduplicate by feedUrl
      const seen = new Set();
      const uniqueResults = results.filter(r => {
        if (!r.feedUrl) return false;
        const normalized = r.feedUrl.toLowerCase().trim();
        if (seen.has(normalized)) return false;
        seen.add(normalized);
        return true;
      });

      setSearchResults(uniqueResults);
      if (uniqueResults.length === 0) showToast('Nessun risultato trovato');
    } catch (err) {
      console.error(err);
      showToast('Errore nella ricerca');
    }
    setSearchLoading(false);
  }, [searchQuery, showToast]);

  // ---------------------------------------------------------------------------
  // Public API – now thin wrappers around the hook
  // ---------------------------------------------------------------------------
  const playEpisode = useCallback((episode, folderEpisodes, index) => {
    if (!episode) return;
    const newPlaylist = folderEpisodes || [episode];
    const foundIndex = newPlaylist.findIndex(ep => ep.id === episode.id);
    const newIndex = index >= 0 ? index : (foundIndex >= 0 ? foundIndex : 0);

    // Update refs BEFORE invoking playByIndex so the 'ended' listener sees the right list
    playlistRef.current = newPlaylist;
    playlistIdxRef.current = newIndex;
    setPlaylist(newPlaylist);

    playByIndex(newIndex);
  }, [playByIndex]);

  const togglePlay = useCallback(() => {
    hookTogglePlay();
  }, [hookTogglePlay]);

  const seekTo = useCallback((time) => {
    hookSeekTo(time);
    setProgress(time);
  }, [hookSeekTo]);

  const skip = useCallback((seconds) => {
    hookSkip(seconds);
    // progress will be updated by the timeupdate listener, but we keep UI in sync immediately
    setProgress(prev => Math.max(0, Math.min(duration, prev + seconds)));
  }, [hookSkip, duration]);

  const changePlaybackRate = useCallback(() => {
    const rates = [1, 1.2, 1.5, 2];
    const nextRate = rates[(rates.indexOf(playbackRate) + 1) % rates.length];
    hookSetPlaybackRate(nextRate);
    setPlaybackRate(nextRate);
    showToast(`Velocità: ${nextRate}x`);
  }, [playbackRate, hookSetPlaybackRate, showToast]);

  const playNext = useCallback(() => {
    if (window.NativeAudioBridge?.playNextTrack) {
      window.NativeAudioBridge.playNextTrack();
      return;
    }
    const nextIdx = playlistIdxRef.current + 1;
    if (playlistRef.current.length > 0 && nextIdx < playlistRef.current.length) {
      playByIndex(nextIdx, { autoAdvance: true });
    } else {
      showToast('Playlist terminata');
    }
  }, [playByIndex, showToast]);

  const playPrev = useCallback(() => {
    if (window.NativeAudioBridge?.playPrevTrack) {
      window.NativeAudioBridge.playPrevTrack();
      return;
    }
    const audio = getAudio();
    if (audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }
    const prevIdx = playlistIdxRef.current - 1;
    if (prevIdx >= 0) {
      playByIndex(prevIdx);
    }
  }, [playByIndex, getAudio]);

  const stopPlayback = useCallback(() => {
    hookReset();
    setCurrentEpisode(null);
    setIsPlaying(false);
    setPlaylist([]);
    setPlaylistIndex(-1);
    setProgress(0);
    setDuration(0);
    // reset hook refs (positions are kept so the episode can be resumed later)
    playlistRef.current = [];
    playlistIdxRef.current = -1;
    syncPositions();
  }, [hookReset, syncPositions]);

  const addFolder = useCallback((name) => {
    const id = 'folder_' + Date.now();
    setFolders(prev => [...prev, { id, name, createdAt: Date.now() }]);
    setEpisodes(prev => ({ ...prev, [id]: [] }));
    showToast(`Cartella "${name}" creata`);
    return id;
  }, [showToast]);

  const deleteFolder = useCallback((folderId) => {
    const folderEps = episodes[folderId] || [];
    // Remove the downloaded audio files too, otherwise they stay on the device forever.
    folderEps.forEach(ep => {
      if (ep.localPath) {
        Filesystem.deleteFile({ path: ep.localPath, directory: Directory.Data })
          .catch(e => console.warn('Delete file failed:', ep.localPath, e));
      }
    });
    if (currentEpisode && folderEps.some(ep => ep.id === currentEpisode.id)) stopPlayback();
    if (downloadQueueFolderRef.current === folderId) cancelDownloadsRef.current = true;
    setFolders(prev => prev.filter(f => f.id !== folderId));
    setEpisodes(prev => {
      const copy = { ...prev };
      delete copy[folderId];
      return copy;
    });
    showToast('Cartella eliminata');
  }, [episodes, currentEpisode, stopPlayback, showToast]);

  const renameFolder = useCallback((folderId, newName) => {
    setFolders(prev => prev.map(f => f.id === folderId ? { ...f, name: newName } : f));
    showToast('Cartella rinominata');
  }, [showToast]);

  const addEpisodeToFolder = useCallback(async (folderId, episode) => {
    const folderEps = episodes[folderId] || [];
    if (folderEps.find(e => e.audioUrl === episode.audioUrl)) {
      showToast('Episodio gia presente nella cartella');
      return;
    }

    const epId = 'ep_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    setEpisodes(prev => {
      const currentFolderEps = prev[folderId] || [];
      if (currentFolderEps.find(e => e.audioUrl === episode.audioUrl)) return prev;
      return { ...prev, [folderId]: [...currentFolderEps, { ...episode, id: epId, addedAt: Date.now(), isDownloading: true }] };
    });
    showToast('Download avviato...');
    try {
      const fileName = `${epId}.${getAudioExtension(episode.audioUrl)}`;
      const result = await Filesystem.downloadFile({
        url: episode.audioUrl,
        path: fileName,
        directory: Directory.Data
      });
      if (!folderStillExists(folderId, fileName)) return;
      setEpisodes(prev => {
        const folderEps = prev[folderId] || [];
        return {
          ...prev,
          [folderId]: folderEps.map(e => e.id === epId ? {
            ...e,
            isDownloading: false,
            localPath: fileName,
            nativePath: result.path,
          } : e)
        };
      });
      showToast('Download completato!');
    } catch (err) {
      console.error('Download error:', err);
      showToast('Errore nel download dell\'episodio');
      setEpisodes(prev => {
        const folderEps = prev[folderId] || [];
        return { ...prev, [folderId]: folderEps.filter(e => e.id !== epId) };
      });
    }
  }, [episodes, showToast]);

  const addEpisodesToFolder = useCallback(async (folderId, episodeList) => {
    const incoming = (episodeList || []).filter(ep => ep?.audioUrl);
    if (incoming.length === 0) {
      showToast('Nessun episodio da scaricare');
      return;
    }

    const existingUrls = new Set((episodes[folderId] || []).map(ep => ep.audioUrl));
    const toDownload = incoming
      .filter(ep => !existingUrls.has(ep.audioUrl))
      .map(ep => ({
        ...ep,
        id: 'ep_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
        addedAt: Date.now(),
        isDownloading: true,
      }));

    if (toDownload.length === 0) {
      showToast('Tutti gli episodi sono gia nella cartella');
      return;
    }

    cancelDownloadsRef.current = false;
    downloadQueueFolderRef.current = folderId;
    setEpisodes(prev => {
      const folderEps = prev[folderId] || [];
      const urls = new Set(folderEps.map(ep => ep.audioUrl));
      const uniqueToDownload = toDownload.filter(ep => !urls.has(ep.audioUrl));
      return { ...prev, [folderId]: [...folderEps, ...uniqueToDownload] };
    });

    showToast(`Download avviato: ${toDownload.length} episodi`);
    setDownloadQueue({
      folderId,
      total: toDownload.length,
      completed: 0,
      failed: 0,
      currentTitle: '',
      isCancelling: false,
    });

    let completed = 0;
    let failed = 0;
    for (const episode of toDownload) {
      if (cancelDownloadsRef.current) break;
      setDownloadQueue(prev => prev ? { ...prev, completed, failed, currentTitle: episode.title || 'Episodio' } : prev);
      try {
        const fileName = `${episode.id}.${getAudioExtension(episode.audioUrl)}`;
        const result = await Filesystem.downloadFile({
          url: episode.audioUrl,
          path: fileName,
          directory: Directory.Data
        });
        completed += 1;
        if (!folderStillExists(folderId, fileName)) break;
        setEpisodes(prev => {
          const folderEps = prev[folderId] || [];
          return {
            ...prev,
            [folderId]: folderEps.map(ep => ep.id === episode.id ? {
              ...ep,
              isDownloading: false,
              localPath: fileName,
              nativePath: result.path,
            } : ep)
          };
        });
      } catch (err) {
        if (cancelDownloadsRef.current) break;
        failed += 1;
        console.error('Bulk download error:', err);
        setEpisodes(prev => {
          const folderEps = prev[folderId] || [];
          return { ...prev, [folderId]: folderEps.filter(ep => ep.id !== episode.id) };
        });
      }
      setDownloadQueue(prev => prev ? { ...prev, completed, failed } : prev);
    }

    if (cancelDownloadsRef.current) {
      const pendingIds = toDownload.slice(completed + failed).map(ep => ep.id);
      setEpisodes(prev => {
        if (!prev[folderId]) return prev; // folder was deleted meanwhile
        const folderEps = prev[folderId];
        return { ...prev, [folderId]: folderEps.filter(ep => !pendingIds.includes(ep.id)) };
      });
      showToast(`Download annullato: ${completed} completati`);
    } else if (failed > 0) {
      showToast(`Scaricati ${completed}, errori ${failed}`);
    } else {
      showToast(`Download completato: ${completed} episodi`);
    }
    setDownloadQueue(null);
    cancelDownloadsRef.current = false;
    downloadQueueFolderRef.current = null;
  }, [episodes, showToast]);

  const cancelDownloadQueue = useCallback(() => {
    cancelDownloadsRef.current = true;
    setDownloadQueue(prev => prev ? { ...prev, isCancelling: true } : prev);
    showToast('Annullamento download...');
  }, [showToast]);

  const setFolderPreference = useCallback((folderId, key, value) => {
    setFolderPrefs(prev => ({
      ...prev,
      [folderId]: {
        ...(prev[folderId] || {}),
        [key]: value,
      },
    }));
  }, []);

  const toggleAutoDownloadFeed = useCallback((feedUrl, folderId, feedTitle) => {
    if (!feedUrl || !folderId) return;
    setAutoDownloadFeeds(prev => {
      if (prev[feedUrl]?.folderId === folderId) {
        const next = { ...prev };
        delete next[feedUrl];
        showToast('Download automatico disattivato');
        return next;
      }
      showToast('Download automatico attivato');
      return { ...prev, [feedUrl]: { folderId, title: feedTitle || feedUrl, enabledAt: Date.now() } };
    });
  }, [showToast]);

  // Remember the newest episode seen for an auto-download feed, so only later ones are fetched.
  const markAutoDownloadChecked = useCallback((feedUrl, latestPubTs) => {
    if (!feedUrl) return;
    setAutoDownloadFeeds(prev => {
      const entry = prev[feedUrl];
      if (!entry) return prev;
      const current = entry.lastPubDate || 0;
      const next = Math.max(current, latestPubTs || 0);
      if (next === current) return prev;
      return { ...prev, [feedUrl]: { ...entry, lastPubDate: next } };
    });
  }, []);

  const deleteEpisodes = useCallback((folderId, episodeIds) => {
    setEpisodes(prev => {
      const folderEps = prev[folderId] || [];
      folderEps.filter(e => episodeIds.includes(e.id)).forEach(ep => {
        if (ep.localPath) {
          Filesystem.deleteFile({ path: ep.localPath, directory: Directory.Data }).catch(e => console.error(e));
        }
      });
      return { ...prev, [folderId]: folderEps.filter(e => !episodeIds.includes(e.id)) };
    });
    if (currentEpisode && episodeIds.includes(currentEpisode.id)) stopPlayback();
    showToast(`${episodeIds.length} episod${episodeIds.length > 1 ? 'i eliminati' : 'io eliminato'}`);
  }, [currentEpisode, showToast, stopPlayback]);

  const moveEpisode = useCallback((fromFolder, toFolder, episodeId) => {
    setEpisodes(prev => {
      const ep = (prev[fromFolder] || []).find(e => e.id === episodeId);
      if (!ep) return prev;
      return {
        ...prev,
        [fromFolder]: prev[fromFolder].filter(e => e.id !== episodeId),
        [toFolder]: [...(prev[toFolder] || []), ep]
      };
    });
    showToast('Episodio spostato');
  }, [showToast]);

  return {
    folders, episodes, currentEpisode, isPlaying, progress, duration,
    playbackRate, positions, playlist, playlistIndex, toast,
    downloadQueue, folderPrefs, autoDownloadFeeds,
    searchQuery, setSearchQuery, searchResults, setSearchResults,
    searchLoading, setSearchLoading, searchPodcasts,
    addFolder, deleteFolder, renameFolder,
    addEpisodeToFolder, addEpisodesToFolder, deleteEpisodes, moveEpisode,
    cancelDownloadQueue, setFolderPreference, toggleAutoDownloadFeed, markAutoDownloadChecked,
    playEpisode, togglePlay, seekTo, skip, changePlaybackRate,
    playNext, playPrev, stopPlayback, showToast
  };
}
