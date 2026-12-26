import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { THEMES, BOARD_PRESETS } from '../lib/themes';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { api } from '../lib/api';
import Board from '../components/Board';

function Toggle({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="check" style={{ alignItems: 'flex-start' }}>
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}{hint && <><br /><small>{hint}</small></>}</span>
    </label>
  );
}

export default function Settings() {
  const { me, settings, updateSettings, refresh } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<'look' | 'board' | 'game' | 'profile' | 'security'>('look');
  const [bio, setBio] = useState(me?.bio || '');
  const [country, setCountry] = useState(me?.country || '');
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  useEffect(() => { setBio(me?.bio || ''); setCountry(me?.country || ''); }, [me]);

  const save = async (patch: Parameters<typeof updateSettings>[0]) => {
    try { await updateSettings(patch); } catch (e: any) { toast.push({ text: e.message, kind: 'error' }); }
  };

  return (
    <div className="container">
      <h1>Settings</h1>
      {!me && <div className="offer mb">You are not signed in: settings are saved in this browser only. <Link to="/register">Create an account</Link> to keep them everywhere.</div>}
      <div className="tabs">
        <button className={tab === 'look' ? 'active' : ''} onClick={() => setTab('look')}>Website theme</button>
        <button className={tab === 'board' ? 'active' : ''} onClick={() => setTab('board')}>Chessboard</button>
        <button className={tab === 'game' ? 'active' : ''} onClick={() => setTab('game')}>Game behaviour</button>
        {me && <button className={tab === 'profile' ? 'active' : ''} onClick={() => setTab('profile')}>Profile</button>}
        {me && <button className={tab === 'security' ? 'active' : ''} onClick={() => setTab('security')}>Password</button>}
      </div>

      {tab === 'look' && (
        <div className="card">
          <h2 className="card-title">Choose a theme</h2>
          <p className="dim">Your theme is saved to your account and follows you on every device.</p>
          <div className="theme-cards">
            {THEMES.map((t) => (
              <button key={t.id} className={`theme-card ${settings.theme === t.id ? 'active' : ''}`} onClick={() => save({ theme: t.id })}>
                <div className="prev" style={{ background: t.id === 'wallpaper' ? `linear-gradient(rgba(0,0,0,.35), rgba(0,0,0,.35)), url(/wallpaper.jpg) center/cover` : t.swatch[0], boxShadow: t.id === 'purple' || t.id === 'orange' ? `inset 0 0 40px ${t.swatch[1]}55` : undefined }}>
                  <i style={t.id === 'white' ? { background: '#fff', borderColor: '#e5e7eb' } : undefined} />
                  <span style={{ background: t.swatch[1], boxShadow: t.id === 'purple' || t.id === 'orange' ? `0 0 14px ${t.swatch[1]}` : undefined }} />
                </div>
                <div className="meta"><b>{t.name}{settings.theme === t.id ? ' \u2713' : ''}</b><small className="dim">{t.desc}</small></div>
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === 'board' && (
        <div className="tour-layout">
          <div className="card">
            <h2 className="card-title">Board colours</h2>
            <div className="board-presets">
              {BOARD_PRESETS.map((b) => (
                <button key={b.id} className={`board-preset ${settings.boardPreset === b.id ? 'active' : ''}`} onClick={() => save({ boardPreset: b.id, boardLight: b.light, boardDark: b.dark })}>
                  <div className="mini-board">
                    {Array.from({ length: 16 }, (_, i) => <div key={i} style={{ background: (Math.floor(i / 4) + i) % 2 ? b.dark : b.light }} />)}
                  </div>
                  {b.name}
                </button>
              ))}
            </div>
            <h3>Custom colours</h3>
            <div className="row" style={{ flexWrap: 'wrap', gap: 18 }}>
              <label className="row">Light squares <input type="color" value={settings.boardLight} onChange={(e) => save({ boardPreset: 'custom', boardLight: e.target.value })} style={{ width: 48, height: 34, padding: 2 }} /></label>
              <label className="row">Dark squares <input type="color" value={settings.boardDark} onChange={(e) => save({ boardPreset: 'custom', boardDark: e.target.value })} style={{ width: 48, height: 34, padding: 2 }} /></label>
            </div>
            <div className="stack mt">
              <Toggle label="Show coordinates (a-h, 1-8)" value={settings.showCoords} onChange={(v) => save({ showCoords: v })} />
              <Toggle label="Highlight legal moves and last move" value={settings.highlightMoves} onChange={(v) => save({ highlightMoves: v })} />
              <div className="field"><label>Piece animation: {settings.animationMs} ms</label><input type="range" min={0} max={500} step={50} value={settings.animationMs} onChange={(e) => save({ animationMs: Number(e.target.value) })} /></div>
            </div>
          </div>
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Preview</h3>
            <Board fen="r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4" lastMove={['d1', 'h5']} id="preview" />
          </div>
        </div>
      )}

      {tab === 'game' && (
        <div className="card stack">
          <Toggle label="Sound effects" value={settings.sound} onChange={(v) => save({ sound: v })} />
          <Toggle label="Always promote to a queen" hint="Skip the promotion menu." value={settings.autoQueen} onChange={(v) => save({ autoQueen: v })} />
          <Toggle label="Show chat in games" hint="Turn off to hide all chat during games. You can still chat in teams." value={settings.chatEnabled} onChange={(v) => save({ chatEnabled: v })} />
        </div>
      )}

      {tab === 'profile' && me && (
        <form className="card stack" onSubmit={async (e) => {
          e.preventDefault();
          try { await api('/auth/profile', { method: 'PUT', body: { bio, country } }); await refresh(); toast.push({ text: 'Profile saved', kind: 'success' }); }
          catch (err: any) { toast.push({ text: err.message, kind: 'error' }); }
        }}>
          <div className="field"><label>Country or city</label><input maxLength={40} value={country} onChange={(e) => setCountry(e.target.value)} placeholder="e.g. Saudi Arabia" /></div>
          <div className="field"><label>About you</label><textarea rows={4} maxLength={400} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Favourite opening, chess goals..." /></div>
          <div className="row"><button className="btn btn-primary">Save profile</button><Link to={`/@/${me.username}`}>View my public profile</Link></div>
        </form>
      )}

      {tab === 'security' && me && (
        <form className="card stack" style={{ maxWidth: 440 }} onSubmit={async (e) => {
          e.preventDefault();
          if (pw.next !== pw.confirm) return toast.push({ text: 'The new passwords do not match.', kind: 'error' });
          try { await api('/auth/password', { method: 'POST', body: { current: pw.current, next: pw.next } }); setPw({ current: '', next: '', confirm: '' }); toast.push({ text: 'Password changed', kind: 'success' }); }
          catch (err: any) { toast.push({ text: err.message, kind: 'error' }); }
        }}>
          <div className="field"><label>Current password</label><input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></div>
          <div className="field"><label>New password (8+ characters)</label><input type="password" autoComplete="new-password" minLength={8} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></div>
          <div className="field"><label>Repeat new password</label><input type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></div>
          <button className="btn btn-primary">Change password</button>
        </form>
      )}
    </div>
  );
}
