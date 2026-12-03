// src/useAudioPlayer.js
import { useRef, useCallback, useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';

const NEAR_END_SEC = 1.5;
const READY_TIMEOUT_MS = 2500;
const FALLBACK_AUDIO_EXTENSIONS = ['mp3', 'm4a', 'aac', 'ogg', 'opus', 'wav'];

function isAbsoluteNativePath(path) {
  return typeof path === 'string' && (path.startsWith('/') || /^[A-Za-z]:[\\/]/.test(path));
}

function isPlayableWebSrc(path) {
  return typeof path === 'string' && (
    path.startsWith('http://') ||
    path.startsWith('https://') ||
    path.startsWith('blob:') ||
    path.startsWith('data:') ||
    path.includes('/_capacitor_file_/')
  );
}

function getFileName(path) {
  if (!path) return '';
  const cleaned = String(path).split('?')[0].split('#')[0].replace(/\\/g, '/');
  return cleaned.slice(cleaned.lastIndexOf('/') + 1);
}

function isLocalEpisode(episode) {
  return !!(episode?.localPath || episode?.nativePath || episode?.id?.startsWith('ep_'));
}

export function useAudioPlayer({
  onTimeUpdate,
  onDurationChange,
  onPlaylistEnd,
  onEpisodeChange,
  onPause,
  onPlay,
}) {
  const audioRef = useRef(null);
  const unbindEventsRef = useRef(null);
  const playlistRef = useRef([]);
  const playlistIdxRef = useRef(-1);
  const positionsRef = useRef({});
  const rateRef = useRef(1);
  const playByIndexRef = useRef(null);
  const handleTrackCompleteRef = useRef(null);
  const callbacksRef = useRef({});
  const advancingRef = useRef(false);
  const switchingSourceRef = useRef(false);
  const lastCompletedIdRef = useRef(null);
  const nearEndSinceRef = useRef(0);
  const repeatAllRef = useRef(false);
  const playRequestIdRef = useRef(0);
  const currentAutoAdvanceRef = useRef(false);
  const pausedByFocusLossRef = useRef(false);
  const nativeModeRef = useRef(false);
  const nativePausedRef = useRef(true);
  const nativePositionRef = useRef(0);
  const nativeDurationRef = useRef(0);

  useEffect(() => {
    callbacksRef.current = {
      onTimeUpdate,
      onDurationChange,
      onPlaylistEnd,
      onEpisodeChange,
      onPause,
      onPlay,
    };
  }, [onTimeUpdate, onDurationChange, onPlaylistEnd, onEpisodeChange, onPause, onPlay]);

  const resolveEpisodeSrc = useCallback(async (episode) => {
    if (episode.localPath || episode.id?.startsWith('ep_')) {
      const localCandidates = [
        episode.localPath,
        episode.nativePath,
        getFileName(episode.localPath),
        getFileName(episode.nativePath),
        episode.id?.startsWith('ep_') ? `${episode.id}.mp3` : '',
        ...(episode.id?.startsWith('ep_')
          ? FALLBACK_AUDIO_EXTENSIONS.map(ext => `${episode.id}.${ext}`)
          : []),
      ].filter(Boolean);

      const seen = new Set();
      const uniqueCandidates = localCandidates.filter(path => {
        if (seen.has(path)) return false;
        seen.add(path);
        return true;
      });

      if (isPlayableWebSrc(episode.localPath)) {
        return episode.localPath;
      }
      if (isPlayableWebSrc(episode.nativePath)) {
        return episode.nativePath;
      }
      if (episode.localPath?.startsWith('file://')) {
        return Capacitor.convertFileSrc(episode.localPath);
      }
      if (isAbsoluteNativePath(episode.localPath)) {
        return Capacitor.convertFileSrc(`file://${episode.localPath}`);
      }
      if (episode.nativePath?.startsWith('file://')) {
        return Capacitor.convertFileSrc(episode.nativePath);
      }
      if (isAbsoluteNativePath(episode.nativePath)) {
        return Capacitor.convertFileSrc(`file://${episode.nativePath}`);
      }

      for (const path of uniqueCandidates) {
        if (path.startsWith('file://')) {
          return Capacitor.convertFileSrc(path);
        }
        if (isAbsoluteNativePath(path)) {
          return Capacitor.convertFileSrc(`file://${path}`);
        }
        if (isPlayableWebSrc(path)) {
          return path;
        }

        try {
          await Filesystem.stat({ directory: Directory.Data, path });
          const { uri } = await Filesystem.getUri({ directory: Directory.Data, path });
          return Capacitor.convertFileSrc(uri);
        } catch (_) {
          // Try the next known local path shape before falling back to the network URL.
        }
      }
      console.warn('Local file not found, falling back to URL', episode.id);
    }
    return episode.audioUrl || '';
  }, []);

  const clearAudioSource = useCallback((audio) => {
    audio.pause();
    try {
      audio.src = '';
      audio.load();
    } catch (_) {}
  }, []);

  const waitForSourceReady = useCallback((audio, requestId, isCurrentRequest) => {
    if (!audio.src || audio.readyState >= HTMLMediaElement.HAVE_METADATA) {
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        audio.removeEventListener('loadedmetadata', onReady);
        audio.removeEventListener('canplay', onReady);
        audio.removeEventListener('error', onError);
        clearTimeout(timer);
      };
      const finish = (fn) => {
        if (settled) return;
        settled = true;
        cleanup();
        fn();
      };
      const onReady = () => finish(resolve);
      const onError = () => finish(() => reject(audio.error || new Error('Audio source failed')));
      const timer = setTimeout(() => {
        if (!isCurrentRequest() || playRequestIdRef.current !== requestId) {
          finish(resolve);
          return;
        }
        finish(resolve);
      }, READY_TIMEOUT_MS);

      audio.addEventListener('loadedmetadata', onReady);
      audio.addEventListener('canplay', onReady);
      audio.addEventListener('error', onError);
    });
  }, []);

  const updateMediaSession = useCallback((episode) => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: episode.title || 'Podcast',
      artist: episode.podcastTitle || episode.author || '',
      artwork: episode.imageUrl
        ? [{ src: episode.imageUrl.replace(/^http:\/\//, 'https://'), sizes: '512x512', type: 'image/jpeg' }]
        : [],
    });
    navigator.mediaSession.playbackState = 'playing';
  }, []);

  const acquireWakeLock = useCallback(async () => {
    if (window.NativeAudioBridge?.acquireCpuWakeLock) {
      try {
        window.NativeAudioBridge.acquireCpuWakeLock();
      } catch (_) { /* ignore */ }
    }
    if (window.NativeAudioBridge?.requestAudioFocus) {
      try {
        window.NativeAudioBridge.requestAudioFocus();
      } catch (_) { /* ignore */ }
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    if (window.NativeAudioBridge?.releaseCpuWakeLock) {
      try {
        window.NativeAudioBridge.releaseCpuWakeLock();
      } catch (_) { /* ignore */ }
    }
  }, []);

  const stopNativeLocalAudio = useCallback(() => {
    if (window.NativeAudioBridge?.stopLocalAudio) {
      try {
        window.NativeAudioBridge.stopLocalAudio();
      } catch (_) { /* ignore */ }
    }
    nativeModeRef.current = false;
    nativePausedRef.current = true;
    nativePositionRef.current = 0;
    nativeDurationRef.current = 0;
  }, []);

  const setRepeatAll = useCallback((value) => {
    repeatAllRef.current = !!value;
  }, []);

  const advanceToIndex = useCallback((idx, expectedRequestId = playRequestIdRef.current) => {
    const list = playlistRef.current;

    // Reset the completed-ID guard so the incoming episode can complete normally.
    lastCompletedIdRef.current = null;

    if (idx < list.length && playByIndexRef.current) {
      if (playRequestIdRef.current !== expectedRequestId) return;
      playByIndexRef.current(idx, { autoAdvance: true });
      return;
    }

    if (repeatAllRef.current && list.length > 0 && playByIndexRef.current) {
      if (playRequestIdRef.current !== expectedRequestId) return;
      playByIndexRef.current(0, { autoAdvance: true });
      return;
    }

    advancingRef.current = false;
    callbacksRef.current.onPlaylistEnd?.();
    releaseWakeLock();
  }, [releaseWakeLock]);

  const checkNearEnd = useCallback((audio) => {
    const dur = audio.duration;
    if (!dur || !Number.isFinite(dur) || audio.paused) {
      return;
    }
    if (dur < 10 || audio.currentTime < 5) {
      return;
    }
    const remaining = dur - audio.currentTime;
    if (remaining > 0 && remaining <= NEAR_END_SEC) {
      handleTrackCompleteRef.current?.();
    }
  }, []);

  const handleTrackComplete = useCallback(() => {
    if (advancingRef.current) return;

    const audio = audioRef.current;
    const completedId = nativeModeRef.current
      ? playlistRef.current[playlistIdxRef.current]?.id
      : audio?._currentEpisodeId;
    if (!completedId) return;

    if (lastCompletedIdRef.current === completedId) return;
    lastCompletedIdRef.current = completedId;
    advancingRef.current = true;
    nearEndSinceRef.current = 0;

    delete positionsRef.current[completedId];

    const nextIdx = playlistIdxRef.current + 1;
    const list = playlistRef.current;

    advanceToIndex(nextIdx);
  }, [advanceToIndex]);

  const bindAudioEvents = useCallback((audio) => {
    let lastPositionSave = 0;

    const onEnded = () => handleTrackCompleteRef.current?.();

    const onError = () => {
      if (switchingSourceRef.current) return;
      const epId = audio._currentEpisodeId;
      if (!epId || advancingRef.current) return;
      const episode = playlistRef.current[playlistIdxRef.current];
      const canTryRemote =
        episode?.id === epId &&
        episode.audioUrl &&
        audio.src !== episode.audioUrl &&
        !audio._fallbackTried;

      if (canTryRemote) {
        audio._fallbackTried = true;
        audio.src = episode.audioUrl;
        audio.load();
        audio.play().then(() => acquireWakeLock()).catch(() => {
          callbacksRef.current.onPause?.();
        });
        return;
      }

      if (!currentAutoAdvanceRef.current) {
        advancingRef.current = false;
        callbacksRef.current.onPause?.();
        return;
      }
      console.error('Audio error, skipping to next episode', audio.error);
      advancingRef.current = true;
      delete positionsRef.current[epId];
      advanceToIndex(playlistIdxRef.current + 1, audio._playRequestId);
    };

    const onTimeUpdate = () => {
      const t = audio.currentTime;
      callbacksRef.current.onTimeUpdate?.(t);

      const epId = audio._currentEpisodeId;
      if (epId && Date.now() - lastPositionSave > 2000) {
        positionsRef.current[epId] = t;
        lastPositionSave = Date.now();
      }

      if (audio.ended) {
        handleTrackCompleteRef.current?.();
        return;
      }
      checkNearEnd(audio);
    };

    const onLoadedMetadata = () => {
      callbacksRef.current.onDurationChange?.(audio.duration);
    };

    const onDurationChangeEvt = () => {
      callbacksRef.current.onDurationChange?.(audio.duration);
    };

    const onPauseEvt = () => {
      if (switchingSourceRef.current) return;
      callbacksRef.current.onPause?.();
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
    };

    const onPlayEvt = () => {
      callbacksRef.current.onPlay?.();
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
    };

    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('durationchange', onDurationChangeEvt);
    audio.addEventListener('pause', onPauseEvt);
    audio.addEventListener('play', onPlayEvt);

    return () => {
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('durationchange', onDurationChangeEvt);
      audio.removeEventListener('pause', onPauseEvt);
      audio.removeEventListener('play', onPlayEvt);
    };
  }, [checkNearEnd, advanceToIndex, acquireWakeLock]);

  const recreateAudio = useCallback(() => {
    if (unbindEventsRef.current) {
      try { unbindEventsRef.current(); } catch (_) {}
      unbindEventsRef.current = null;
    }
    if (audioRef.current) {
      const oldAudio = audioRef.current;
      oldAudio.pause();
      try {
        oldAudio.removeAttribute('src');
        oldAudio.load();
      } catch (_) {}
      oldAudio.remove();
      audioRef.current = null;
    }

    const audio = document.createElement('audio');
    audio.preload = 'auto';
    audio.setAttribute('playsinline', '');
    audio.setAttribute('webkit-playsinline', '');
    document.body.appendChild(audio);
    audioRef.current = audio;

    unbindEventsRef.current = bindAudioEvents(audio);
    return audio;
  }, [bindAudioEvents]);

  const getAudio = useCallback(() => {
    if (!audioRef.current) {
      recreateAudio();
    }
    return audioRef.current;
  }, [recreateAudio]);

  const playByIndex = useCallback(
    async (idx, options = {}) => {
      const { autoAdvance = false } = options;
      const requestId = ++playRequestIdRef.current;
      currentAutoAdvanceRef.current = autoAdvance;
      const list = playlistRef.current;
      if (!list || idx < 0 || idx >= list.length) {
        advancingRef.current = false;
        return;
      }

      const episode = list[idx];

      const canUseNative =
        Capacitor.isNativePlatform() &&
        (!!window.NativeAudioBridge?.playPlaylist || (isLocalEpisode(episode) && !!window.NativeAudioBridge?.playLocalAudio));

      if (canUseNative) {
        const audio = audioRef.current;
        if (audio) {
          clearAudioSource(audio);
        }
        nativeModeRef.current = true;
        nativePausedRef.current = false;
        nativePositionRef.current = 0;
        nativeDurationRef.current = 0;

        if (!autoAdvance) {
          advancingRef.current = false;
          lastCompletedIdRef.current = null;
        }

        playlistIdxRef.current = idx;
        callbacksRef.current.onEpisodeChange?.(episode);

        if ('mediaSession' in navigator) {
          updateMediaSession(episode);
        }

        const saved = positionsRef.current[episode.id] || 0;
        try {
          if (window.NativeAudioBridge?.playPlaylist) {
            const cleanPlaylist = list.map(ep => ({
              id: ep.id || '',
              title: ep.title || '',
              podcastTitle: ep.podcastTitle || ep.author || '',
              audioUrl: ep.audioUrl || '',
              localPath: ep.localPath || '',
              nativePath: ep.nativePath || '',
              imageUrl: ep.imageUrl || '',
            }));
            window.NativeAudioBridge.playPlaylist(
              JSON.stringify(cleanPlaylist),
              idx,
              Math.max(0, Math.floor(saved * 1000)),
              rateRef.current,
              requestId
            );
          } else {
            window.NativeAudioBridge.playLocalAudio(
              episode.id || '',
              episode.localPath || '',
              episode.nativePath || '',
              requestId,
              Math.max(0, Math.floor(saved * 1000)),
              rateRef.current
            );
          }
          acquireWakeLock();
        } catch (e) {
          console.error('Native playback failed:', e);
          nativeModeRef.current = false;
          if (autoAdvance) {
            advanceToIndex(idx + 1, requestId);
          } else {
            advancingRef.current = false;
            callbacksRef.current.onPause?.();
          }
        }
        return;
      }

      stopNativeLocalAudio();
      
      // Pivot strategy: recreate the audio element for different episodes to clear WebView pipeline state
      let audio;
      if (audioRef.current && audioRef.current._currentEpisodeId === episode.id) {
        audio = audioRef.current;
      } else {
        audio = recreateAudio();
      }

      // Flag source switching to ignore stray errors and pauses
      switchingSourceRef.current = true;

      const isCurrentRequest = () =>
        playRequestIdRef.current === requestId &&
        audio._currentEpisodeId === episode.id;

      if (!autoAdvance) {
        advancingRef.current = false;
        lastCompletedIdRef.current = null;
      }

      playlistIdxRef.current = idx;
      audio._currentEpisodeId = episode.id;
      audio._playRequestId = requestId;

      callbacksRef.current.onEpisodeChange?.(episode);

      if ('mediaSession' in navigator) {
        updateMediaSession(episode);
      }

      let src;
      try {
        src = await resolveEpisodeSrc(episode);
      } catch (e) {
        if (playRequestIdRef.current !== requestId) return;
        console.error('Failed to resolve audio source', e);
        switchingSourceRef.current = false;
        if (autoAdvance) {
          advanceToIndex(idx + 1, requestId);
        } else {
          advancingRef.current = false;
        }
        return;
      }
      if (playRequestIdRef.current !== requestId) return;
      if (!src) {
        console.error('No audio source for episode', episode.id);
        switchingSourceRef.current = false;
        if (autoAdvance) {
          advanceToIndex(idx + 1, requestId);
        } else {
          advancingRef.current = false;
        }
        return;
      }

      const saved = positionsRef.current[episode.id] || 0;
      const sameSrc = audio.src === src;

      audio.muted = false;
      audio.volume = 1;
      audio._fallbackTried = false;
      audio.playbackRate = rateRef.current;

      if (!sameSrc) {
        audio.src = src;
        audio.playbackRate = rateRef.current;
        audio.load();
      } else {
        switchingSourceRef.current = false;
      }

      const unmuteAfterStart = () => {
        audio.muted = false;
        audio.volume = 1;
      };

      const markPlaying = () => {
        if (!isCurrentRequest()) return;
        advancingRef.current = false;
        switchingSourceRef.current = false;
        nearEndSinceRef.current = 0;
        lastCompletedIdRef.current = null;
      };

      const startPlayback = () => {
        if (!isCurrentRequest()) return;
        audio
          .play()
          .then(() => {
            if (!isCurrentRequest()) return;
            acquireWakeLock();
            unmuteAfterStart();
            markPlaying();
          })
          .catch((e) => {
            if (!isCurrentRequest()) {
              if (playRequestIdRef.current === requestId) {
                switchingSourceRef.current = false;
              }
              return;
            }
            console.error('Play error:', e);
            audio.muted = false;
            let attempts = 0;
            const retry = () => {
              if (!isCurrentRequest()) {
                if (playRequestIdRef.current === requestId) {
                  switchingSourceRef.current = false;
                }
                advancingRef.current = false;
                return;
              }
              if (attempts++ >= 5) {
                switchingSourceRef.current = false;
                if (autoAdvance) {
                  advanceToIndex(idx + 1, requestId);
                } else {
                  advancingRef.current = false;
                  callbacksRef.current.onPause?.();
                }
                return;
              }
              setTimeout(() => {
                if (!isCurrentRequest()) return;
                audio.muted = false;
                audio
                  .play()
                  .then(() => {
                    if (!isCurrentRequest()) return;
                    acquireWakeLock();
                    unmuteAfterStart();
                    markPlaying();
                  })
                  .catch(retry);
              }, 400 * attempts);
            };
            retry();
          });
      };

      const seekThenPlay = () => {
        if (!isCurrentRequest()) return;
        const dur = audio.duration;
        const needsSeek = saved > 0 && dur && Number.isFinite(dur) && saved < dur - 5;

        if (!needsSeek) {
          startPlayback();
          return;
        }

        let seekDone = false;
        const afterSeek = () => {
          if (!isCurrentRequest()) return;
          if (seekDone) return;
          seekDone = true;
          audio.removeEventListener('seeked', afterSeek);
          startPlayback();
        };
        audio.addEventListener('seeked', afterSeek, { once: true });
        try {
          audio.currentTime = saved;
        } catch (e) {
          console.error(e);
          afterSeek();
          return;
        }
        setTimeout(afterSeek, 80);
      };

      const prepareAndStart = async () => {
        try {
          await waitForSourceReady(audio, requestId, isCurrentRequest);
        } catch (e) {
          if (!isCurrentRequest()) return;
          const canTryRemote =
            episode.audioUrl &&
            src !== episode.audioUrl &&
            !audio._fallbackTried;

          if (canTryRemote) {
            audio._fallbackTried = true;
            src = episode.audioUrl;
            audio.src = episode.audioUrl;
            audio.playbackRate = rateRef.current;
            audio.load();
            try {
              await waitForSourceReady(audio, requestId, isCurrentRequest);
            } catch (remoteError) {
              console.error('Remote fallback failed:', remoteError);
              switchingSourceRef.current = false;
              if (autoAdvance) {
                advanceToIndex(idx + 1, requestId);
              } else {
                advancingRef.current = false;
                callbacksRef.current.onPause?.();
              }
              return;
            }
          } else {
            console.error('Audio source failed:', e);
            switchingSourceRef.current = false;
            if (autoAdvance) {
              advanceToIndex(idx + 1, requestId);
            } else {
              advancingRef.current = false;
              callbacksRef.current.onPause?.();
            }
            return;
          }
        }

        seekThenPlay();
      };

      prepareAndStart();
    },
    [clearAudioSource, updateMediaSession, acquireWakeLock, advanceToIndex, stopNativeLocalAudio, recreateAudio, resolveEpisodeSrc, waitForSourceReady]
  );

  useEffect(() => {
    playByIndexRef.current = playByIndex;
    handleTrackCompleteRef.current = handleTrackComplete;
  }, [playByIndex, handleTrackComplete]);

  useEffect(() => {
    const isCurrentNativeRequest = (event) =>
      nativeModeRef.current &&
      (event.detail?.requestId === undefined || event.detail?.requestId === playRequestIdRef.current);

    const onReady = (event) => {
      if (!isCurrentNativeRequest(event)) return;
      nativeDurationRef.current = (event.detail?.duration || 0) / 1000;
      callbacksRef.current.onDurationChange?.(nativeDurationRef.current);
    };

    const onProgress = (event) => {
      if (!isCurrentNativeRequest(event)) return;
      const position = (event.detail?.position || 0) / 1000;
      const duration = (event.detail?.duration || 0) / 1000;
      nativePositionRef.current = position;
      nativeDurationRef.current = duration;
      callbacksRef.current.onTimeUpdate?.(position);
      if (duration > 0) callbacksRef.current.onDurationChange?.(duration);

      const episodeId = playlistRef.current[playlistIdxRef.current]?.id;
      if (episodeId) positionsRef.current[episodeId] = position;
    };

    const onEpisodeChanged = (event) => {
      if (!nativeModeRef.current) return;
      const episodeId = event.detail?.message;
      const list = playlistRef.current;
      const foundIdx = list.findIndex(ep => ep.id === episodeId);
      if (foundIdx >= 0) {
        playlistIdxRef.current = foundIdx;
        const ep = list[foundIdx];
        callbacksRef.current.onEpisodeChange?.(ep);
        if ('mediaSession' in navigator) updateMediaSession(ep);
      }
    };

    const onPlaylistEnded = () => {
      if (!nativeModeRef.current) return;
      nativeModeRef.current = false;
      nativePausedRef.current = true;
      advancingRef.current = false;
      callbacksRef.current.onPlaylistEnd?.();
      callbacksRef.current.onPause?.();
    };

    const onPlayEvt = (event) => {
      if (!isCurrentNativeRequest(event)) return;
      nativePausedRef.current = false;
      advancingRef.current = false;
      lastCompletedIdRef.current = null;
      callbacksRef.current.onPlay?.();
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
    };

    const onPauseEvt = (event) => {
      if (!isCurrentNativeRequest(event)) return;
      nativePausedRef.current = true;
      callbacksRef.current.onPause?.();
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
    };

    const onEnded = (event) => {
      if (!isCurrentNativeRequest(event)) return;
      nativePausedRef.current = true;
      handleTrackCompleteRef.current?.();
    };

    const onError = (event) => {
      if (!isCurrentNativeRequest(event)) return;
      console.error('Native audio error:', event.detail?.message || '');
      nativeModeRef.current = false;
      nativePausedRef.current = true;
      if (currentAutoAdvanceRef.current) {
        advanceToIndex(playlistIdxRef.current + 1, event.detail.requestId);
      } else {
        advancingRef.current = false;
        callbacksRef.current.onPause?.();
      }
    };

    window.addEventListener('nativeLocalAudioReady', onReady);
    window.addEventListener('nativeLocalAudioProgress', onProgress);
    window.addEventListener('nativeLocalAudioPlay', onPlayEvt);
    window.addEventListener('nativeLocalAudioPause', onPauseEvt);
    window.addEventListener('nativeLocalAudioEnded', onEnded);
    window.addEventListener('nativeLocalAudioError', onError);
    window.addEventListener('nativeEpisodeChanged', onEpisodeChanged);
    window.addEventListener('nativePlaylistEnded', onPlaylistEnded);
    return () => {
      window.removeEventListener('nativeLocalAudioReady', onReady);
      window.removeEventListener('nativeLocalAudioProgress', onProgress);
      window.removeEventListener('nativeLocalAudioPlay', onPlayEvt);
      window.removeEventListener('nativeLocalAudioPause', onPauseEvt);
      window.removeEventListener('nativeLocalAudioEnded', onEnded);
      window.removeEventListener('nativeLocalAudioError', onError);
      window.removeEventListener('nativeEpisodeChanged', onEpisodeChanged);
      window.removeEventListener('nativePlaylistEnded', onPlaylistEnded);
    };
  }, [advanceToIndex, updateMediaSession]);

  // Visibility change listener to handle tab/app focus
  useEffect(() => {
    const onVisibilityChange = () => {
      const audio = audioRef.current;
      if (!audio) return;
      if (document.visibilityState !== 'visible') return;
      if (audio.ended || (audio.duration && audio.currentTime >= audio.duration - 0.5)) {
        handleTrackCompleteRef.current?.();
      } else {
        checkNearEnd(audio);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [checkNearEnd]);



  const playCurrent = useCallback(() => {
    if (nativeModeRef.current) {
      if (window.NativeAudioBridge?.resumeLocalAudio) {
        try {
          window.NativeAudioBridge.resumeLocalAudio();
          acquireWakeLock();
        } catch (e) {
          console.error(e);
        }
      }
      return;
    }
    if (switchingSourceRef.current) return;
    const audio = getAudio();
    if (!audio.src) return;
    audio.volume = 1;
    if (audio.ended) audio.currentTime = 0;
    audio.play().then(() => {
      pausedByFocusLossRef.current = false;
      acquireWakeLock();
    }).catch((e) => {
      console.error(e);
      callbacksRef.current.onPause?.();
    });
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
  }, [getAudio, acquireWakeLock]);

  const pauseCurrent = useCallback(() => {
    if (nativeModeRef.current) {
      if (window.NativeAudioBridge?.pauseLocalAudio) {
        try {
          window.NativeAudioBridge.pauseLocalAudio();
        } catch (e) {
          console.error(e);
        }
      }
      return;
    }
    if (switchingSourceRef.current) return;
    const audio = getAudio();
    if (!audio.paused) audio.pause();
    pausedByFocusLossRef.current = false;
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
    releaseWakeLock();
  }, [getAudio, releaseWakeLock]);

  const togglePlay = useCallback(() => {
    if (nativeModeRef.current) {
      if (nativePausedRef.current) {
        playCurrent();
      } else {
        pauseCurrent();
      }
      return;
    }
    const audio = getAudio();
    if (audio.paused) {
      playCurrent();
    } else {
      pauseCurrent();
    }
  }, [getAudio, playCurrent, pauseCurrent]);

  const seekTo = useCallback((seconds) => {
    nearEndSinceRef.current = 0;
    if (nativeModeRef.current) {
      nativePositionRef.current = seconds;
      if (window.NativeAudioBridge?.seekLocalAudio) {
        window.NativeAudioBridge.seekLocalAudio(Math.max(0, Math.floor(seconds * 1000)));
      }
      return;
    }
    getAudio().currentTime = seconds;
  }, [getAudio]);

  const skip = useCallback((seconds) => {
    nearEndSinceRef.current = 0;
    // Reset completion guards so that skipping near/past the end
    // doesn't leave advancingRef stuck or block handleTrackComplete.
    advancingRef.current = false;
    lastCompletedIdRef.current = null;
    if (nativeModeRef.current) {
      const duration = nativeDurationRef.current || 0;
      const next = Math.max(0, Math.min(duration, nativePositionRef.current + seconds));
      nativePositionRef.current = next;
      if (window.NativeAudioBridge?.seekLocalAudio) {
        window.NativeAudioBridge.seekLocalAudio(Math.floor(next * 1000));
      }
      return;
    }
    const audio = getAudio();
    audio.currentTime = Math.max(0, Math.min(audio.duration || 0, audio.currentTime + seconds));
  }, [getAudio]);

  const setPlaybackRate = useCallback((rate) => {
    rateRef.current = rate;
    if (nativeModeRef.current && window.NativeAudioBridge?.setLocalAudioRate) {
      window.NativeAudioBridge.setLocalAudioRate(rate);
    }
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, []);

  const reset = useCallback(() => {
    playRequestIdRef.current += 1;
    stopNativeLocalAudio();
    recreateAudio();
    advancingRef.current = false;
    currentAutoAdvanceRef.current = false;
    lastCompletedIdRef.current = null;
    nearEndSinceRef.current = 0;
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'none';
    releaseWakeLock();
  }, [recreateAudio, releaseWakeLock, stopNativeLocalAudio]);

  useEffect(() => {
    const playNext = () => {
      if (nativeModeRef.current && window.NativeAudioBridge?.playNextTrack) {
        window.NativeAudioBridge.playNextTrack();
        return;
      }
      const nextIdx = playlistIdxRef.current + 1;
      if (nextIdx < playlistRef.current.length) playByIndex(nextIdx, { autoAdvance: true });
    };
    const playPrev = () => {
      if (nativeModeRef.current && window.NativeAudioBridge?.playPrevTrack) {
        window.NativeAudioBridge.playPrevTrack();
        return;
      }
      const audio = getAudio();
      if (audio.currentTime > 3) {
        audio.currentTime = 0;
        return;
      }
      const prevIdx = playlistIdxRef.current - 1;
      if (prevIdx >= 0) playByIndex(prevIdx);
    };

    if ('mediaSession' in navigator) {
      navigator.mediaSession.setActionHandler('play', () => playCurrent());
      navigator.mediaSession.setActionHandler('pause', () => pauseCurrent());
      navigator.mediaSession.setActionHandler('previoustrack', () => playPrev());
      navigator.mediaSession.setActionHandler('nexttrack', () => playNext());
      navigator.mediaSession.setActionHandler('seekbackward', () => skip(-15));
      navigator.mediaSession.setActionHandler('seekforward', () => skip(30));
    }
  }, [playByIndex, getAudio, playCurrent, pauseCurrent, skip]);

  useEffect(() => {
    const onTransientLoss = () => {
      const audio = audioRef.current;
      if (audio && !audio.paused) {
        pausedByFocusLossRef.current = true;
        audio.pause();
      }
    };
    const onPermanentLoss = () => {
      const audio = audioRef.current;
      pausedByFocusLossRef.current = false;
      if (audio && !audio.paused) audio.pause();
    };
    const onCanDuck = () => {
      const audio = audioRef.current;
      if (audio && !audio.paused) audio.volume = 0.25;
    };
    const onFocusGain = () => {
      const audio = audioRef.current;
      if (!audio) return;
      audio.volume = 1;
      if (audio.src && audio.paused && pausedByFocusLossRef.current) {
        audio.play().then(() => {
          pausedByFocusLossRef.current = false;
          acquireWakeLock();
        }).catch(() => {});
      }
    };
    window.addEventListener('nativeAudioFocusLossTransient', onTransientLoss);
    window.addEventListener('nativeAudioFocusLoss', onPermanentLoss);
    window.addEventListener('nativeAudioCanDuck', onCanDuck);
    window.addEventListener('nativeAudioFocusGain', onFocusGain);
    return () => {
      window.removeEventListener('nativeAudioFocusLossTransient', onTransientLoss);
      window.removeEventListener('nativeAudioFocusLoss', onPermanentLoss);
      window.removeEventListener('nativeAudioCanDuck', onCanDuck);
      window.removeEventListener('nativeAudioFocusGain', onFocusGain);
    };
  }, [acquireWakeLock]);

  useEffect(() => {
    return () => {
      if (window.NativeAudioBridge?.stopLocalAudio) {
        try { window.NativeAudioBridge.stopLocalAudio(); } catch (_) {}
      }
      if (unbindEventsRef.current) {
        try { unbindEventsRef.current(); } catch (_) {}
      }
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        try {
          audio.removeAttribute('src');
          audio.load();
        } catch (_) {}
        audio.remove();
      }
    };
  }, []);

  return {
    playlistRef,
    playlistIdxRef,
    positionsRef,
    getAudio,
    playByIndex,
    togglePlay,
    seekTo,
    skip,
    setPlaybackRate,
    reset,
    setRepeatAll,
  };
}
