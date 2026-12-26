import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { getSocket, emitAck } from '../lib/socket';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';

interface Msg { id: string; userId: string; username: string; text: string; createdAt: string }

/**
 * Chat with safety controls: server filters profanity/links and rate-limits; users can
 * turn chat off in Settings, blocked players are hidden, and any message can be reported.
 */
export default function Chat({ room, title = 'Chat' }: { room: string; title?: string }) {
  const { me, settings } = useAuth();
  const toast = useToast();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [blocked, setBlocked] = useState<string[]>([]);
  const [allowed, setAllowed] = useState(true);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!me || !settings.chatEnabled) return;
    const s = getSocket();
    let active = true;
    const join = () => emitAck('chat:join', { room }).then((r) => active && setAllowed(!r?.error));
    join();
    api<Msg[]>(`/chat/${room}`).then((m) => active && setMsgs(m)).catch(() => setAllowed(false));
    api<{ id: string }[]>('/blocks').then((b) => active && setBlocked(b.map((x) => x.id))).catch(() => {});
    const onMsg = (m: Msg & { room: string }) => { if (m.room === room) setMsgs((all) => [...all.slice(-150), m]); };
    s.on('chat:message', onMsg);
    s.on('connect', join);
    return () => { active = false; s.off('chat:message', onMsg); s.off('connect', join); s.emit('chat:leave', { room }); };
  }, [room, me, settings.chatEnabled]);

  useEffect(() => { logRef.current?.scrollTo(0, logRef.current.scrollHeight); }, [msgs]);

  if (!me) return <div className="card"><h3>{title}</h3><p className="dim"><Link to="/login">Sign in</Link> to chat.</p></div>;
  if (!settings.chatEnabled) return <div className="card"><h3>{title}</h3><p className="dim">Chat is turned off. You can enable it in <Link to="/settings">Settings</Link>.</p></div>;
  if (!allowed) return null;

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    const r = await emitAck('chat:send', { room, text });
    if (r?.error) toast.push({ text: r.error, kind: 'error' });
    else setText('');
  };
  const report = async (m: Msg) => {
    if (!confirm(`Report ${m.username} for this message?\n\n"${m.text}"`)) return;
    await api('/reports', { body: { username: m.username, reason: 'chat', messageId: m.id, text: m.text } });
    toast.push({ text: 'Thanks. A moderator will review it.', kind: 'success' });
  };

  return (
    <div className="card chat">
      <div className="row-between"><h3 style={{ margin: 0 }}>{title}</h3><small>Be kind {'\u00B7'} no links</small></div>
      <div className="chat-log" ref={logRef}>
        {msgs.filter((m) => !blocked.includes(m.userId)).map((m) => (
          <div key={m.id} className="chat-msg">
            <b><Link to={`/@/${m.username}`}>{m.username}</Link></b>{m.text}
            {m.userId !== me.id && <button className="btn-icon report" title="Report message" onClick={() => report(m)}>{'\u2691'}</button>}
          </div>
        ))}
        {!msgs.length && <div className="dim" style={{ fontSize: '0.85rem' }}>No messages yet. Say hi!</div>}
      </div>
      <form onSubmit={send}>
        <input value={text} maxLength={140} onChange={(e) => setText(e.target.value)} placeholder="Type a message..." aria-label="Chat message" />
        <button className="btn btn-primary">Send</button>
      </form>
    </div>
  );
}
