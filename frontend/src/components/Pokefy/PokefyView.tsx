import { useMemo } from 'react'
import { usePokefy } from '../../context/usePokefy'
import { files, filterTracks, formatTime, regions, type Gen } from '../../data/pokefyTracks'
import './Pokefy.css'

const colors = ['#ffd166','#95dbbc','#79c8f7','#bba6fc','#f7a7cb','#82e4d6','#ff9a68','#e48794']
const icons = {
  play: 'M5 2v16l12-8z', pause: 'M4 3h4v14H4zm8 0h4v14h-4z',
  prev: 'M3 3h3v14H3zm14 0v14L6 10z', next: 'M14 3h3v14h-3zM3 3v14l11-7z',
  volume: 'M1 7h4l5-5v16l-5-5H1zm11-1v2q2 2 0 4v2q6-4 0-8zm2-4v2q7 6 0 12v2q11-8 0-16z',
  mute: 'M1 7h4l5-5v16l-5-5H1zm11 0 1-1 2 2 2-2 2 1-3 3 3 3-2 1-2-2-2 2-1-1 2-3z',
  shuffle: 'M1 4h4l9 10h1v-3l5 4-5 4v-3h-2L4 6H1zm0 10h3l3-3 1 2-3 3H1zM10 7l3-3h2V1l5 4-5 4V6h-1l-2 3z',
  loop: 'M2 12V5h11V2l5 4-5 4V7H4v5zm16-4v7H7v3l-5-4 5-4v3h9V8z',
  pin: 'M5 2h10v2h-2v6l3 3h-5v5l-1 2-1-2v-5H4l3-3V4H5z',
  note: 'M8 3l9-2v12a3 3 0 1 1-2-3V5l-5 1v9a3 3 0 1 1-2-3z',
}
function Icon({ name }: { name: keyof typeof icons }) {
  return <svg width="19" height="19" viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d={icons[name]} /></svg>
}

function Cartridge({ gen }: { gen: Gen }) {
  return <svg className="pf-cart pixelated" viewBox="0 0 64 64" shapeRendering="crispEdges" aria-label={'Generation ' + gen + ' cartridge'} role="img">
    <path fill="#090e19" d="M3 2h51v4h6v56H3z" />
    <path fill="#76879b" d="M5 3h48v4h5v52H5z" />
    <path fill="#aec1d4" d="M5 3h48v2H7v53H5z"/>
    <path fill="#425268" d="M9 8h45v9H9zM10 20h43v34H10zM26 55h11l-5 4z" />
    {[9,12,15].map(y => <path key={y} stroke="#29394c" d={'M4 '+y+'h5m45 0h5'}/>)}
    <text x="32" y="14" fontSize="5" textAnchor="middle" fill="#dff1ff" fontFamily="Silkscreen">GEN 0{gen}</text>
    <path fill={colors[gen-1]} d="M12 22h39v30H12z"/>
    <path fill="#fff" opacity=".38" d="M12 22h20L12 42zm0 23 23-23h5L12 50z"/>
    <path fill="#223453" d="M12 44l9-9 5 5 13-13 12 12v13H12z"/>
    <path fill="#101b30" d="M12 48l12-6 8 4 12-8 7 6v8H12z"/>
    <path fill="#f7fbff" d="M34 32l5-5 5 5-3-1-2 2-2-2zM15 26h8v2h-8z"/>
    <text x="31" y="50" fontSize="5" textAnchor="middle" fill="white" fontFamily="Silkscreen">{regions[gen-1]}</text>
  </svg>
}

export function MiniPlayer({ open, active }: { open: () => void; active: boolean }) {
  const { player, currentTrack, isPlaying, pinned, muted } = usePokefy()
  return <div className="pf-mini">
    <button type="button" onClick={open} aria-label="Open Pokéfy" aria-expanded={active} title={currentTrack.title}><Icon name="note"/><span>{currentTrack.title}</span></button>
    <button type="button" aria-label={isPlaying ? 'Pause music' : 'Play music'} onClick={() => player.toggle()}><Icon name={isPlaying ? 'pause' : 'play'} /></button>
    <button type="button" aria-label="Pin playback" aria-pressed={pinned} onClick={() => player.set({ pinned: !pinned })}><Icon name="pin" /></button>
    <button type="button" aria-label="Mute game" aria-pressed={muted} onClick={() => player.set({ muted: !muted })}><Icon name={muted ? 'mute' : 'volume'} /></button>
  </div>
}

export function PokefyView() {
  const { player, currentTrack: track, isPlaying, volume, muted, pinned, currentTime, duration,
    durations, isLoop, isShuffle, searchQuery, activeGenFilter: gen, warning } = usePokefy()
  const installed = useMemo(() => filterTracks('ALL', '').filter(t => files.has(t.audioSrc)), [])
  const catalogRows = useMemo(() => {
    const list = filterTracks(gen, searchQuery).sort((a, b) => Number(files.has(b.audioSrc)) - Number(files.has(a.audioSrc)))
    return <div className="pf-list" key={gen + searchQuery}>
          {list.map(t => <button type="button" key={t.id} aria-current={t === track} title={t.game + ' · ' + (t.aliases?.[0] ?? t.title)}
            className={'pokefy-track-row' + (t === track ? ' is-playing' : '')} onClick={() => files.has(t.audioSrc) ? player.start([t]) : player.patch({ warning: 'Local file missing: ' + t.title })}>
            <span>{t === track ? '▶' : ''}</span><span><b>{t.number}.</b> {t.title}</span>
            <span className="pf-badge" style={{ color: colors[t.gen-1] }}>{t.gen === 5 && t.aliases ? t.aliases[1].toUpperCase() : t.region}</span>
            <span>{!files.has(t.audioSrc) ? 'N/A' : durations[t.id] ? formatTime(durations[t.id]) : t.duration}</span>
          </button>)}
          {!list.length && <p>No tracks match your search.</p>}
        </div>
  }, [gen, searchQuery, track, durations, player])
  const progress = duration ? currentTime / duration * 100 : 0
  return <section className="pokefy" aria-label="Pokéfy music player">
    <div className="pokefy-header">
      <div className="pf-brand">
        <svg viewBox="0 0 24 24" width="40" height="40" shapeRendering="crispEdges" aria-hidden="true">
          <path fill="#899bb1" d="M1 11h2V6h2V4h2V2h10v2h2v2h2v5h2v8h-4v-9h-1V7h-2V5H8v2H6v3H5v9H1z"/>
          <circle cx="12" cy="14" r="8" stroke="#090f18" strokeWidth="2" fill="#f1f5f9"/>
          <path fill="#ec554b" d="M5 13a7 7 0 0 1 14 0z"/><path stroke="#111728" strokeWidth="2" d="M4 14h16"/>
          <circle cx="12" cy="14" r="2.5" fill="white" stroke="#111728" strokeWidth="1.5"/>
        </svg>
        <div>POKÉFY<small>[MUSIC PLAYER]</small></div>
      </div>
      <input type="search" aria-label="Search tracks" placeholder="Search tracks..." value={searchQuery}
        onChange={e => player.patch({ searchQuery: e.target.value })}/>
      <div className="pf-filters">
        {(['ALL',1,2,3,4,5,6,7,8] as const).map(g => <button type="button" key={g}
          className={'pokefy-btn' + (g === gen ? ' is-active' : '')} aria-pressed={g === gen}
          onClick={() => player.patch({ activeGenFilter: g })}>{g === 'ALL' ? g : 'GEN ' + g}</button>)}
      </div>
    </div>
    <div className="pokefy-body">
      <div className="pokefy-box pf-now">
        <div className="pf-heading"><Icon name="note"/> NOW PLAYING
          <button type="button" className={'pokefy-btn pf-pin' + (pinned ? ' is-active' : '')} aria-pressed={pinned}
            title="Keep playing across pages and battles" onClick={() => player.set({ pinned: !pinned })}>
            <Icon name="pin"/>{pinned ? 'Pinned' : 'Pin'}</button>
        </div>
        <div className="pf-deck">
          <div className="pf-art"><Cartridge gen={track.gen}/>
            <div><strong>{track.title}</strong><span>Gen {track.gen} • {track.game}</span></div>
          </div>
          <div className="pf-bars" data-playing={isPlaying} aria-hidden="true">{Array.from({ length: 42 }, (_, i) =>
            <i key={i} style={{ height: (16 + 78 * Math.sin(i * .31) ** 4) + '%', animationDelay: -i * .17 + 's', animationDuration: .45 + (i % 7) / 10 + 's' }} />)}</div>
          <div className="pf-seek"><input type="range" aria-label="Seek" min="0" max={duration || 1} step=".1" disabled={!duration}
            value={currentTime} style={{ backgroundSize: progress + '% 100%' }} onChange={e => player.seek(e.target.valueAsNumber)}/>
            <span>{formatTime(currentTime)} / {duration ? formatTime(duration) : track.duration}</span></div>
          <div className="pf-transport">
            <button type="button" aria-label="Shuffle" aria-pressed={isShuffle} className={'pokefy-btn' + (isShuffle ? ' is-active' : '')}
              onClick={() => player.set({ isShuffle: !isShuffle })}><Icon name="shuffle"/></button>
            <button type="button" aria-label="Previous" className="pokefy-btn" onClick={() => player.step(-1)}><Icon name="prev"/></button>
            <button type="button" aria-label={isPlaying ? 'Pause' : 'Play'} className="pokefy-btn" onClick={() => player.toggle()}><Icon name={isPlaying ? 'pause' : 'play'}/></button>
            <button type="button" aria-label="Next" className="pokefy-btn" onClick={() => player.step(1)}><Icon name="next"/></button>
            <button type="button" aria-label={'Loop: '+isLoop} title={'Loop: '+isLoop} className={'pokefy-btn' + (isLoop !== 'off' ? ' is-active' : '')}
              onClick={() => player.set({ isLoop: isLoop === 'playlist' ? 'track' : isLoop === 'track' ? 'off' : 'playlist' })}>
              <Icon name="loop"/>{isLoop === 'track' && '1'}</button>
          </div>
          <div className="pf-volume"><button type="button" aria-label={muted ? 'Unmute' : 'Mute'} aria-pressed={muted} onClick={() => player.set({ muted: !muted })}>
            <Icon name={muted ? 'mute' : 'volume'}/></button>
            <input type="range" aria-label="Music volume" min="0" max="1" step=".01" value={volume}
              style={{ backgroundSize: volume * 100 + '% 100%' }} onChange={e => player.set({ volume: e.target.valueAsNumber })}/>
          </div>
          {(warning || !installed.length) && <small className="pf-warning" role="status">{warning || 'No local audio installed.'}</small>}
        </div>
      </div>
      <div className="pokefy-box pf-catalog">
        <div className="pf-heading">SOUNDTRACKS ({gen === 'ALL' ? 'ALL GENERATIONS' : 'GEN ' + gen + ' • ' + regions[gen-1]})</div>
        {catalogRows}
      </div>
    </div>
  </section>
}
