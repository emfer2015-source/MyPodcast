import React from 'react';
import { IconPlay, IconPause, IconSkipNext, IconSkipPrev, IconX, IconRotateCcw, IconRotateCw } from './Icons.jsx';
import { secureUrl } from './feeds.js';

function formatTime(s) {
  if (!s || isNaN(s)) return '0:00';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, '0')}`;
}

export default function MiniPlayer({ 
  currentEpisode, isPlaying, progress, duration, playbackRate,
  onTogglePlay, onNext, onPrev, onSeek, onSkip, onChangeSpeed, onStop 
}) {
  if (!currentEpisode) return null;

  const pct = duration > 0 ? (progress / duration) * 100 : 0;

  const handleBarClick = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const ratio = x / rect.width;
    onSeek(ratio * duration);
  };

  return (
    <div className="mini-player">
      <div className="mini-player-content">
        {currentEpisode.imageUrl && (
          <div className="mini-player-cover">
            <img src={secureUrl(currentEpisode.imageUrl)} alt={currentEpisode.title} />
          </div>
        )}
        <div className="mini-player-info">
          <h4>{currentEpisode.title}</h4>
          <p>{currentEpisode.podcastTitle || ''}</p>
        </div>
        <div className="mini-player-controls">
          <button className="icon-btn" onClick={() => onSkip(-15)} title="Indietro 15s"><IconRotateCcw /></button>
          <button className="icon-btn accent main-play" onClick={onTogglePlay} id="player-toggle">
            {isPlaying ? <IconPause /> : <IconPlay />}
          </button>
          <button className="icon-btn" onClick={() => onSkip(30)} title="Avanti 30s"><IconRotateCw /></button>
          <button className="icon-btn stop-btn" onClick={onStop} id="player-stop"><IconX /></button>
        </div>
      </div>
      
      <div className="mini-player-bottom">
        <div className="progress-time">
          <span>{formatTime(progress)}</span>
          <div className="progress-bar-container">
             <div className="progress-bar" onClick={handleBarClick} id="player-progress">
                <div className="progress-fill" style={{ width: `${pct}%` }} />
             </div>
          </div>
          <span>{formatTime(duration)}</span>
        </div>
        <button className="speed-badge" onClick={onChangeSpeed}>{playbackRate}x</button>
      </div>
    </div>
  );
}
