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
  const [folders, setFolders] = useState([]);
  const [episodes, setEpisodes] = useState({});
  const [currentEpisode, setCurrentEpisode] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playlist, setPlaylist] = useState([]);
  const [playlistIndex, setPlaylistIndex] = useState(-1);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [positions, setPositions] = useState({});
  const [toast, setToast] = useState(null);
  const [downloadQueue, setDownloadQueue] = useState(null);
  const [folderPrefs, setFolderPrefs] = useState({});
  const [autoDownloadFeeds, setAutoDownloadFeeds] = useState({});
  // Search related state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);

  const showToastRef = useRef(null);
  const cancelDownloadsRef = useRef(false);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  }, []);
  useEffect(() => { showToastRef.current = showToast; }, [showToast]);

  useEffect(() => {
    const data = loadData();
    setFolders(data.folders || []);
    setEpisodes(data.episodes || {});
    setPositions(data.positions || {});
    setSearchQuery(data.searchQuery || '');
    setSearchResults(data.searchResults || []);
    setFolderPrefs(data.folderPrefs || {});
    setAutoDownloadFeeds(data.autoDownloadFeeds || {});
  }, []);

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
  }, [playbackRate, hookSetPlaybackRate]);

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
    // reset hook refs
    playlistRef.current = [];
    playlistIdxRef.current = -1;
    positionsRef.current = {};
  }, [hookReset]);

  const addFolder = useCallback((name) => {
    const id = 'folder_' + Date.now();
    setFolders(prev => [...prev, { id, name, createdAt: Date.now() }]);
    setEpisodes(prev => ({ ...prev, [id]: [] }));
    showToast(`Cartella "${name}" creata`);
    return id;
  }, [showToast]);

  const deleteFolder = useCallback((folderId) => {
    setFolders(prev => prev.filter(f => f.id !== folderId));
    setEpisodes(prev => {
      const copy = { ...prev };
      delete copy[folderId];
      return copy;
    });
    showToast('Cartella eliminata');
  }, [showToast]);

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
        const folderEps = prev[folderId] || [];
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
    cancelDownloadQueue, setFolderPreference, toggleAutoDownloadFeed,
    playEpisode, togglePlay, seekTo, skip, changePlaybackRate,
    playNext, playPrev, stopPlayback, showToast
  };
}
