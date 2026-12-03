package com.mypodcast.app;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.PlaybackParams;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import android.content.Intent;
import android.os.Build;
import java.io.File;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private AudioManager audioManager;
    private AudioManager.OnAudioFocusChangeListener focusChangeListener;
    private AudioFocusRequest audioFocusRequest;
    private boolean hasFocus = false;
    private PowerManager.WakeLock cpuWakeLock;
    private MediaPlayer localMediaPlayer;
    private Handler localProgressHandler;
    private Runnable localProgressRunnable;
    private int localRequestId = -1;
    private boolean localPrepared = false;
    private boolean pausedByFocusLoss = false;

    public static class NativeEpisode {
        public String id = "";
        public String title = "";
        public String podcastTitle = "";
        public String audioUrl = "";
        public String localPath = "";
        public String nativePath = "";
        public String imageUrl = "";
    }

    private final List<NativeEpisode> currentPlaylist = new ArrayList<>();
    private int currentPlaylistIndex = -1;
    private float currentPlaybackRate = 1.0f;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 101);
            }
        }

        // Disable user gesture requirement for media playback and add native bridge
        final WebView webView = this.bridge.getWebView();
        if (webView != null) {
            webView.getSettings().setMediaPlaybackRequiresUserGesture(false);
            webView.getSettings().setAllowFileAccess(true);
            webView.getSettings().setAllowContentAccess(true);
            webView.getSettings().setDomStorageEnabled(true);
            webView.getSettings().setDatabaseEnabled(true);
            
            // Add a Javascript Interface for CPU Wake Lock and Native Audio controls
            webView.addJavascriptInterface(new Object() {
                @JavascriptInterface
                public void acquireCpuWakeLock() {
                    acquireNativeWakeLock(null, null);
                }

                @JavascriptInterface
                public void releaseCpuWakeLock() {
                    releaseNativeWakeLock();
                }

                @JavascriptInterface
                public void requestAudioFocus() {
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            requestNativeAudioFocus();
                        }
                    });
                }

                @JavascriptInterface
                public void playPlaylist(final String playlistJson, final int startIndex, final int startMs, final float rate, final int requestId) {
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            startPlaylistPlayback(playlistJson, startIndex, startMs, rate, requestId);
                        }
                    });
                }

                @JavascriptInterface
                public void playLocalAudio(final String episodeId, final String localPath, final String nativePath, final int requestId, final int startMs, final float rate) {
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            NativeEpisode ep = new NativeEpisode();
                            ep.id = episodeId != null ? episodeId : "";
                            ep.localPath = localPath != null ? localPath : "";
                            ep.nativePath = nativePath != null ? nativePath : "";
                            currentPlaylist.clear();
                            currentPlaylist.add(ep);
                            currentPlaylistIndex = 0;
                            currentPlaybackRate = rate;
                            localRequestId = requestId;
                            playEpisodeAtIndex(0, startMs, requestId);
                        }
                    });
                }

                @JavascriptInterface
                public void playNextTrack() {
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            nativeNextTrack();
                        }
                    });
                }

                @JavascriptInterface
                public void playPrevTrack() {
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            nativePrevTrack();
                        }
                    });
                }

                @JavascriptInterface
                public void pauseLocalAudio() {
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            if (localMediaPlayer != null && localPrepared && localMediaPlayer.isPlaying()) {
                                pausedByFocusLoss = false;
                                localMediaPlayer.pause();
                                dispatchLocalAudioEvent("nativeLocalAudioPause", localRequestId, 0, 0, "");
                            }
                        }
                    });
                }

                @JavascriptInterface
                public void resumeLocalAudio() {
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            if (localMediaPlayer != null && localPrepared && !localMediaPlayer.isPlaying()) {
                                pausedByFocusLoss = false;
                                requestNativeAudioFocus();
                                localMediaPlayer.start();
                                dispatchLocalAudioEvent("nativeLocalAudioPlay", localRequestId, safePosition(), safeDuration(), "");
                                startLocalProgressUpdates();
                                if (currentPlaylistIndex >= 0 && currentPlaylistIndex < currentPlaylist.size()) {
                                    NativeEpisode ep = currentPlaylist.get(currentPlaylistIndex);
                                    acquireNativeWakeLock(ep.title, ep.podcastTitle);
                                } else {
                                    acquireNativeWakeLock(null, null);
                                }
                            }
                        }
                    });
                }

                @JavascriptInterface
                public void stopLocalAudio() {
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            stopLocalAudioPlayer();
                            releaseNativeWakeLock();
                        }
                    });
                }

                @JavascriptInterface
                public void seekLocalAudio(final int positionMs) {
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            if (localMediaPlayer != null && localPrepared) {
                                localMediaPlayer.seekTo(Math.max(0, positionMs));
                                dispatchLocalAudioEvent("nativeLocalAudioProgress", localRequestId, safePosition(), safeDuration(), "");
                            }
                        }
                    });
                }

                @JavascriptInterface
                public void setLocalAudioRate(final float rate) {
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            setLocalPlaybackRate(rate);
                        }
                    });
                }
            }, "NativeAudioBridge");
        }

        // Initialize AudioManager
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);

        // Create the focus change listener
        focusChangeListener = new AudioManager.OnAudioFocusChangeListener() {
            @Override
            public void onAudioFocusChange(int focusChange) {
                final WebView wv = bridge != null ? bridge.getWebView() : null;
                if (wv == null) return;

                switch (focusChange) {
                    case AudioManager.AUDIOFOCUS_GAIN:
                        hasFocus = true;
                        if (localMediaPlayer != null && localPrepared) {
                            localMediaPlayer.setVolume(1f, 1f);
                            if (pausedByFocusLoss && !localMediaPlayer.isPlaying()) {
                                pausedByFocusLoss = false;
                                localMediaPlayer.start();
                                dispatchLocalAudioEvent("nativeLocalAudioPlay", localRequestId, safePosition(), safeDuration(), "");
                                startLocalProgressUpdates();
                            }
                        }
                        dispatchSimpleEvent(wv, "nativeAudioFocusGain");
                        break;
                    case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT:
                        // Phone call, navigation prompt, etc.: pause and resume on GAIN.
                        hasFocus = false;
                        if (localMediaPlayer != null && localPrepared && localMediaPlayer.isPlaying()) {
                            pausedByFocusLoss = true;
                            localMediaPlayer.pause();
                            dispatchLocalAudioEvent("nativeLocalAudioPause", localRequestId, safePosition(), safeDuration(), "");
                        }
                        dispatchSimpleEvent(wv, "nativeAudioFocusLossTransient");
                        break;
                    case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK:
                        if (localMediaPlayer != null && localPrepared) {
                            localMediaPlayer.setVolume(0.25f, 0.25f);
                        }
                        dispatchSimpleEvent(wv, "nativeAudioCanDuck");
                        break;
                    case AudioManager.AUDIOFOCUS_LOSS:
                        // Another media app took over: pause and do not auto-resume.
                        hasFocus = false;
                        pausedByFocusLoss = false;
                        if (localMediaPlayer != null && localPrepared && localMediaPlayer.isPlaying()) {
                            localMediaPlayer.pause();
                            dispatchLocalAudioEvent("nativeLocalAudioPause", localRequestId, safePosition(), safeDuration(), "");
                        }
                        dispatchSimpleEvent(wv, "nativeAudioFocusLoss");
                        break;
                }
            }
        };
    }

    private void acquireNativeWakeLock(String title, String podcast) {
        try {
            Context context = getApplicationContext();
            Intent serviceIntent = new Intent(context, MyForegroundService.class);
            if (title != null && !title.isEmpty()) {
                serviceIntent.putExtra("title", title);
            }
            if (podcast != null && !podcast.isEmpty()) {
                serviceIntent.putExtra("podcast", podcast);
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(serviceIntent);
            } else {
                context.startService(serviceIntent);
            }
            android.util.Log.d("MainActivity", "Foreground Service started for audio playback.");
        } catch (Exception e) {
            android.util.Log.e("MainActivity", "Error starting Foreground Service", e);
        }

        try {
            if (cpuWakeLock == null) {
                PowerManager powerManager = (PowerManager) getSystemService(Context.POWER_SERVICE);
                cpuWakeLock = powerManager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "MyPodcast::CpuWakeLock");
            }
            if (!cpuWakeLock.isHeld()) {
                cpuWakeLock.acquire();
                android.util.Log.d("MainActivity", "Acquired CPU Wake Lock successfully.");
            }
        } catch (Exception e) {
            android.util.Log.e("MainActivity", "Error acquiring Wake Lock", e);
        }
    }

    private void releaseNativeWakeLock() {
        try {
            Context context = getApplicationContext();
            Intent serviceIntent = new Intent(context, MyForegroundService.class);
            serviceIntent.setAction("STOP");
            context.startService(serviceIntent);
            android.util.Log.d("MainActivity", "Foreground Service stop intent sent.");
        } catch (Exception e) {
            android.util.Log.e("MainActivity", "Error stopping Foreground Service", e);
        }

        try {
            if (cpuWakeLock != null && cpuWakeLock.isHeld()) {
                cpuWakeLock.release();
                android.util.Log.d("MainActivity", "Released CPU Wake Lock successfully.");
            }
        } catch (Exception e) {
            android.util.Log.e("MainActivity", "Error releasing Wake Lock", e);
        }
    }

    private void requestNativeAudioFocus() {
        if (audioManager != null && focusChangeListener != null) {
            int result;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                AudioAttributes attributes = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build();
                audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(attributes)
                    .setAcceptsDelayedFocusGain(false)
                    .setWillPauseWhenDucked(false)
                    .setOnAudioFocusChangeListener(focusChangeListener)
                    .build();
                result = audioManager.requestAudioFocus(audioFocusRequest);
            } else {
                result = audioManager.requestAudioFocus(
                    focusChangeListener,
                    AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN
                );
            }
            hasFocus = (result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED);
        }
    }

    private void startPlaylistPlayback(String playlistJson, int startIndex, int startMs, float rate, int requestId) {
        currentPlaylist.clear();
        try {
            JSONArray arr = new JSONArray(playlistJson);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject obj = arr.getJSONObject(i);
                NativeEpisode ep = new NativeEpisode();
                ep.id = obj.optString("id", "");
                ep.title = obj.optString("title", "");
                ep.podcastTitle = obj.optString("podcastTitle", "");
                ep.audioUrl = obj.optString("audioUrl", "");
                ep.localPath = obj.optString("localPath", "");
                ep.nativePath = obj.optString("nativePath", "");
                ep.imageUrl = obj.optString("imageUrl", "");
                currentPlaylist.add(ep);
            }
        } catch (Exception e) {
            android.util.Log.e("MainActivity", "Error parsing playlist JSON", e);
        }

        if (currentPlaylist.isEmpty()) {
            dispatchLocalAudioEvent("nativeLocalAudioError", requestId, 0, 0, "Playlist vuota");
            return;
        }

        int targetIndex = Math.max(0, Math.min(startIndex, currentPlaylist.size() - 1));
        currentPlaylistIndex = targetIndex;
        currentPlaybackRate = rate;
        localRequestId = requestId;
        playEpisodeAtIndex(targetIndex, startMs, requestId);
    }

    private void playEpisodeAtIndex(final int index, final int startMs, final int requestId) {
        if (index < 0 || index >= currentPlaylist.size()) {
            dispatchLocalAudioEvent("nativePlaylistEnded", requestId, safePosition(), safeDuration(), "");
            stopLocalAudioPlayer();
            releaseNativeWakeLock();
            return;
        }

        final NativeEpisode episode = currentPlaylist.get(index);
        currentPlaylistIndex = index;

        requestNativeAudioFocus();
        stopLocalAudioPlayer();
        acquireNativeWakeLock(episode.title, episode.podcastTitle);

        File audioFile = resolveLocalAudioFile(episode.id, episode.localPath, episode.nativePath);
        Uri playUri = null;
        if (audioFile != null && audioFile.exists()) {
            playUri = Uri.fromFile(audioFile);
        } else if (episode.audioUrl != null && !episode.audioUrl.trim().isEmpty()) {
            playUri = Uri.parse(episode.audioUrl);
        }

        if (playUri == null) {
            android.util.Log.w("MainActivity", "Episode source not found, trying next: " + episode.title);
            // Skip to next episode seamlessly
            int nextIdx = index + 1;
            if (nextIdx < currentPlaylist.size()) {
                playEpisodeAtIndex(nextIdx, 0, requestId);
            } else {
                dispatchLocalAudioEvent("nativeLocalAudioError", requestId, 0, 0, "File non trovato");
            }
            return;
        }

        try {
            localMediaPlayer = new MediaPlayer();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                AudioAttributes attributes = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build();
                localMediaPlayer.setAudioAttributes(attributes);
            } else {
                localMediaPlayer.setAudioStreamType(AudioManager.STREAM_MUSIC);
            }

            localMediaPlayer.setDataSource(this, playUri);
            localPrepared = false;
            pausedByFocusLoss = false;
            final MediaPlayer player = localMediaPlayer;
            localMediaPlayer.setOnPreparedListener(new MediaPlayer.OnPreparedListener() {
                @Override
                public void onPrepared(MediaPlayer mp) {
                    // Ignore a player that was replaced or stopped while it was buffering.
                    if (mp != localMediaPlayer || player != localMediaPlayer) return;
                    localPrepared = true;
                    setLocalPlaybackRate(currentPlaybackRate);

                    if (startMs > 0) {
                        int duration = mp.getDuration();
                        mp.seekTo(Math.max(0, Math.min(startMs, Math.max(0, duration - 1000))));
                    }

                    mp.start();
                    dispatchLocalAudioEvent("nativeEpisodeChanged", localRequestId, safePosition(), safeDuration(), episode.id);
                    dispatchLocalAudioEvent("nativeLocalAudioReady", localRequestId, safePosition(), safeDuration(), "");
                    dispatchLocalAudioEvent("nativeLocalAudioPlay", localRequestId, safePosition(), safeDuration(), "");
                    startLocalProgressUpdates();
                }
            });
            localMediaPlayer.setOnCompletionListener(new MediaPlayer.OnCompletionListener() {
                @Override
                public void onCompletion(MediaPlayer mp) {
                    if (mp != localMediaPlayer) return;
                    stopLocalProgressUpdates();
                    int nextIdx = currentPlaylistIndex + 1;
                    if (nextIdx < currentPlaylist.size()) {
                        playEpisodeAtIndex(nextIdx, 0, localRequestId);
                    } else {
                        dispatchLocalAudioEvent("nativePlaylistEnded", localRequestId, safePosition(), safeDuration(), "");
                        stopLocalAudioPlayer();
                        releaseNativeWakeLock();
                    }
                }
            });

            localMediaPlayer.setOnErrorListener(new MediaPlayer.OnErrorListener() {
                @Override
                public boolean onError(MediaPlayer mp, int what, int extra) {
                    if (mp != localMediaPlayer) return true;
                    android.util.Log.e("MainActivity", "MediaPlayer error " + what + "/" + extra);
                    stopLocalAudioPlayer();
                    int nextIdx = currentPlaylistIndex + 1;
                    if (nextIdx < currentPlaylist.size()) {
                        playEpisodeAtIndex(nextIdx, 0, localRequestId);
                    } else {
                        dispatchLocalAudioEvent("nativeLocalAudioError", localRequestId, 0, 0, "Errore MediaPlayer " + what);
                    }
                    return true;
                }
            });

            // Asynchronous: a synchronous prepare() on a network stream blocks the UI thread (ANR).
            localMediaPlayer.prepareAsync();
        } catch (Exception e) {
            android.util.Log.e("MainActivity", "Error playing audio episode", e);
            stopLocalAudioPlayer();
            int nextIdx = index + 1;
            if (nextIdx < currentPlaylist.size()) {
                playEpisodeAtIndex(nextIdx, 0, localRequestId);
            } else {
                dispatchLocalAudioEvent("nativeLocalAudioError", localRequestId, 0, 0, e.getMessage() == null ? "Errore audio" : e.getMessage());
            }
        }
    }

    private void nativeNextTrack() {
        if (currentPlaylistIndex + 1 < currentPlaylist.size()) {
            playEpisodeAtIndex(currentPlaylistIndex + 1, 0, localRequestId);
        } else {
            dispatchLocalAudioEvent("nativePlaylistEnded", localRequestId, safePosition(), safeDuration(), "");
        }
    }

    private void nativePrevTrack() {
        if (safePosition() > 3000) {
            if (localMediaPlayer != null && localPrepared) {
                localMediaPlayer.seekTo(0);
                dispatchLocalAudioEvent("nativeLocalAudioProgress", localRequestId, 0, safeDuration(), "");
            }
            return;
        }
        if (currentPlaylistIndex - 1 >= 0) {
            playEpisodeAtIndex(currentPlaylistIndex - 1, 0, localRequestId);
        }
    }

    private File resolveLocalAudioFile(String episodeId, String localPath, String nativePath) {
        List<String> candidates = new ArrayList<>();
        addCandidate(candidates, localPath);
        addCandidate(candidates, nativePath);
        addCandidate(candidates, baseName(localPath));
        addCandidate(candidates, baseName(nativePath));
        if (episodeId != null && episodeId.startsWith("ep_")) {
            String[] extensions = new String[] {"mp3", "m4a", "aac", "ogg", "opus", "wav", "flac"};
            for (String extension : extensions) {
                addCandidate(candidates, episodeId + "." + extension);
            }
        }

        for (String candidate : candidates) {
            File file = fileFromCandidate(candidate);
            if (file != null && file.exists() && file.isFile()) return file;
        }
        return null;
    }

    private void addCandidate(List<String> candidates, String value) {
        if (value == null) return;
        String trimmed = value.trim();
        if (trimmed.length() == 0 || candidates.contains(trimmed)) return;
        candidates.add(trimmed);
    }

    private String baseName(String value) {
        if (value == null) return "";
        String cleaned = value.split("\\?")[0].split("#")[0].replace("\\", "/");
        int idx = cleaned.lastIndexOf("/");
        return idx >= 0 ? cleaned.substring(idx + 1) : cleaned;
    }

    private File fileFromCandidate(String value) {
        if (value == null || value.length() == 0) return null;
        String path = value;
        if (path.startsWith("file://")) {
            path = Uri.parse(path).getPath();
        }
        if (path == null || path.length() == 0 || path.startsWith("http://") || path.startsWith("https://")) {
            return null;
        }
        File file = new File(path);
        if (file.isAbsolute()) return file;
        return new File(getFilesDir(), path);
    }

    private void setLocalPlaybackRate(float rate) {
        currentPlaybackRate = rate;
        if (localMediaPlayer == null || !localPrepared || Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        try {
            float safeRate = Math.max(0.5f, Math.min(rate, 3.0f));
            PlaybackParams params = localMediaPlayer.getPlaybackParams();
            params.setSpeed(safeRate);
            localMediaPlayer.setPlaybackParams(params);
        } catch (Exception e) {
            android.util.Log.w("MainActivity", "Unable to set local playback rate", e);
        }
    }

    private void startLocalProgressUpdates() {
        stopLocalProgressUpdates();
        localProgressHandler = new Handler(Looper.getMainLooper());
        localProgressRunnable = new Runnable() {
            @Override
            public void run() {
                if (localMediaPlayer != null) {
                    dispatchLocalAudioEvent("nativeLocalAudioProgress", localRequestId, safePosition(), safeDuration(), "");
                    localProgressHandler.postDelayed(this, 500);
                }
            }
        };
        localProgressHandler.post(localProgressRunnable);
    }

    private void stopLocalProgressUpdates() {
        if (localProgressHandler != null && localProgressRunnable != null) {
            localProgressHandler.removeCallbacks(localProgressRunnable);
        }
        localProgressHandler = null;
        localProgressRunnable = null;
    }

    private void stopLocalAudioPlayer() {
        stopLocalProgressUpdates();
        localPrepared = false;
        if (localMediaPlayer != null) {
            try {
                localMediaPlayer.stop();
            } catch (Exception ignored) {}
            try {
                localMediaPlayer.release();
            } catch (Exception ignored) {}
            localMediaPlayer = null;
        }
    }

    private int safePosition() {
        try {
            return (localMediaPlayer == null || !localPrepared) ? 0 : localMediaPlayer.getCurrentPosition();
        } catch (Exception e) {
            return 0;
        }
    }

    private int safeDuration() {
        try {
            return (localMediaPlayer == null || !localPrepared) ? 0 : localMediaPlayer.getDuration();
        } catch (Exception e) {
            return 0;
        }
    }

    private void dispatchSimpleEvent(final WebView wv, final String eventName) {
        wv.post(new Runnable() {
            @Override
            public void run() {
                wv.evaluateJavascript("window.dispatchEvent(new CustomEvent('" + eventName + "'));", null);
            }
        });
    }

    private void dispatchLocalAudioEvent(String eventName, int requestId, int positionMs, int durationMs, String message) {
        final WebView wv = bridge == null ? null : bridge.getWebView();
        if (wv == null) return;
        String safeMessage = message == null ? "" : message.replace("\\", "\\\\").replace("'", "\\'");
        String js = "window.dispatchEvent(new CustomEvent('" + eventName + "', { detail: { requestId: " + requestId
            + ", position: " + positionMs
            + ", duration: " + durationMs
            + ", message: '" + safeMessage + "' } }));";
        wv.evaluateJavascript(js, null);
    }

    @Override
    public void onResume() {
        super.onResume();
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        stopLocalAudioPlayer();
        if (audioManager != null && focusChangeListener != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && audioFocusRequest != null) {
                audioManager.abandonAudioFocusRequest(audioFocusRequest);
            } else {
                audioManager.abandonAudioFocus(focusChangeListener);
            }
        }
        releaseNativeWakeLock();
    }
}
