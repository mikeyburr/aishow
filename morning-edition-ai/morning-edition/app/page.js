'use client';
import { useEffect, useRef, useState } from 'react';
import { initializeApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, getDoc, setDoc, addDoc, collection, getDocs, query, orderBy, limit } from 'firebase/firestore';

const app = getApps()[0] || initializeApp(JSON.parse(process.env.NEXT_PUBLIC_FIREBASE_CONFIG || '{"apiKey":"missing","projectId":"missing"}'));
const DEFAULTS = [
  { name: 'NPR News', url: 'https://feeds.npr.org/1001/rss.xml', on: true },
  { name: 'BBC World', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', on: true }];
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

async function todayFromGoogle(token) {
  const get = async url => {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) throw new Error('Google Calendar or Tasks could not be read. Reconnect and check both APIs are enabled.');
    return r.json();
  };
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const end = new Date(start); end.setDate(end.getDate() + 1);
  const cal = 'https://www.googleapis.com/calendar/v3';
  const { items: cals = [] } = await get(`${cal}/users/me/calendarList`);
  const events = (await Promise.all(cals.filter(c => c.selected || c.primary).map(async c => {
    const q = new URLSearchParams({ timeMin: start.toISOString(), timeMax: end.toISOString(), singleEvents: true, orderBy: 'startTime', maxResults: 100 });
    const { items = [] } = await get(`${cal}/calendars/${encodeURIComponent(c.id)}/events?${q}`);
    return items.map(e => ({ title: e.summary || 'Busy', time: e.start.dateTime ? new Date(e.start.dateTime).toLocaleTimeString([], { timeStyle: 'short' }) : 'All day' }));
  }))).flat();
  const ymd = d => d.toLocaleDateString('en-CA') + 'T00:00:00.000Z';
  const tasksApi = 'https://tasks.googleapis.com/tasks/v1';
  const { items: lists = [] } = await get(`${tasksApi}/users/@me/lists`);
  for (const l of lists) {
    const { items = [] } = await get(`${tasksApi}/lists/${l.id}/tasks?showCompleted=false&dueMin=${ymd(start)}&dueMax=${ymd(end)}`);
    events.push(...items.map(t => ({ title: t.title, time: 'Reminder' })));
  }
  return events;
}

export default function Page() {
  const [user, setUser] = useState(null);
  const [feeds, setFeeds] = useState(null);
  const [past, setPast] = useState([]);
  const [token, setToken] = useState('');
  const [notes, setNotes] = useState('');
  const [duo, setDuo] = useState(false);
  const [count, setCount] = useState(3);
  const [show, setShow] = useState(null);
  const [src, setSrc] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(0);
  const [rate, setRate] = useState(1);
  const audio = useRef(null);
  const db = () => getFirestore(app);

  useEffect(() => onAuthStateChanged(getAuth(app), async u => {
    setUser(u); setFeeds(null); setPast([]); setShow(null); setSrc('');
    if (!u) return;
    try {
      const saved = await getDoc(doc(db(), 'users', u.uid));
      setFeeds(saved.data()?.feeds || DEFAULTS);
      const q = query(collection(db(), 'users', u.uid, 'briefings'), orderBy('created', 'desc'), limit(10));
      setPast((await getDocs(q)).docs.map(d => d.data()));
    } catch { setStatus('Could not load your saved data. Check Firestore rules, then reload.'); }
  }), []);

  async function connect() {
    try {
      const p = new GoogleAuthProvider();
      p.addScope('https://www.googleapis.com/auth/calendar.readonly');
      p.addScope('https://www.googleapis.com/auth/tasks.readonly');
      const res = await signInWithPopup(getAuth(app), p);
      setToken(GoogleAuthProvider.credentialFromResult(res).accessToken);
    } catch (e) { setStatus(e.message); }
  }
  function saveFeeds(next) {
    setFeeds(next);
    setDoc(doc(db(), 'users', user.uid), { feeds: next }).catch(() => setStatus('Feed change was not saved.'));
  }
  function addFeed(e) {
    e.preventDefault();
    const { name, url } = Object.fromEntries(new FormData(e.target));
    saveFeeds([...feeds, { name, url, on: true }]); e.target.reset();
  }
  async function api(path, body) {
    const r = await fetch(`/api/${path}`, { method: 'POST', body: JSON.stringify(body),
      headers: { 'content-type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` } });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Request failed.');
    return path === 'tts' ? r.blob() : r.json();
  }
  async function voice(briefing) {
    setStatus('Recording in the studio…');
    const blob = await api('tts', briefing);
    if (src) URL.revokeObjectURL(src);
    const url = URL.createObjectURL(blob);
    setSrc(url); audio.current.src = url; audio.current.playbackRate = rate;
    await audio.current.play().then(() => setStatus(''), () => setStatus('Ready. Press play.'));
  }
  async function run(fn) {
    setBusy(true);
    try { await fn(); } catch (e) { setStatus(e.message); }
    setBusy(false);
  }
  const generate = () => run(async () => {
    audio.current.pause();
    setStatus('Gathering headlines…');
    const { stories, failed } = await api('rss', { feeds: feeds.filter(f => f.on), count });
    let calendar = null, warn = failed.length ? `Skipped ${failed.join(', ')}. ` : '';
    if (token) try { calendar = await todayFromGoogle(token); } catch (e) { warn += e.message; }
    setStatus(warn + 'Writing the script…');
    const date = new Date().toLocaleDateString('en-US', { dateStyle: 'full' });
    const { segments } = await api('script', { duo, data: { date, stories, calendar, reminders: notes } });
    const briefing = { date, segments, duo, links: stories.map(({ source, title, link }) => ({ source, title, link: link || '' })), created: Date.now() };
    setShow(briefing); setSrc('');
    setPast(p => [briefing, ...p].slice(0, 10));
    addDoc(collection(db(), 'users', user.uid, 'briefings'), briefing).catch(() => setStatus('Briefing was not saved.'));
    await voice(briefing);
  });

  return (<main>
    <header>
      <h1>Morning Edition AI</h1>
      <span className={playing ? 'lamp on' : 'lamp'}>On air</span>
      <button onClick={connect}>{token ? 'Calendar connected' : user ? 'Connect calendar' : 'Sign in with Google'}</button>
    </header>

    <section className="deck">
      <button className="big" onClick={generate} disabled={busy || !feeds?.some(f => f.on) && !notes}>{busy ? 'Producing…' : 'Generate & Play'}</button>
      <p role="status">{status || (user ? 'Generate your morning briefing.' : 'Sign in to begin.')}</p>
      <audio ref={audio} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onTimeUpdate={e => setTime(e.target.currentTime)} onDurationChange={e => setLength(e.target.duration || 0)} />
      <div className="row">
        <button disabled={!src} onClick={() => playing ? audio.current.pause() : audio.current.play()}>{playing ? 'Pause' : 'Play'}</button>
        <input type="range" aria-label="Seek" className="grow" min="0" max={length || 1} step="0.1" value={time} disabled={!src}
          onChange={e => { audio.current.currentTime = +e.target.value; setTime(+e.target.value); }} />
        <span>{clock(time)} / {clock(length)}</span>
        <select aria-label="Speed" value={rate} onChange={e => { setRate(+e.target.value); audio.current.playbackRate = +e.target.value; }}>
          {[0.75, 1, 1.25, 1.5, 2].map(r => <option key={r} value={r}>{r}×</option>)}
        </select>
        {src && <a href={src} download="morning-edition.wav">Download</a>}
      </div>
      <div className="row">
        <label><input type="checkbox" checked={duo} onChange={e => setDuo(e.target.checked)} /> Two hosts</label>
        <label>Headlines per feed <select value={count} onChange={e => setCount(+e.target.value)}>{[3, 4, 5].map(n => <option key={n}>{n}</option>)}</select></label>
      </div>
    </section>

    <div className="cols">
      <aside>
        <h2>News feeds</h2>
        {feeds?.map((f, i) => (<div className="row" key={i}>
          <label className="grow"><input type="checkbox" checked={f.on} onChange={() => saveFeeds(feeds.map((x, j) => j === i ? { ...x, on: !x.on } : x))} /> {f.name}</label>
          <button aria-label={`Remove ${f.name}`} onClick={() => saveFeeds(feeds.filter((_, j) => j !== i))}>Remove</button>
        </div>))}
        {feeds && <form onSubmit={addFeed}>
          <input name="name" placeholder="Feed name" required />
          <input name="url" type="url" placeholder="RSS address" required />
          <button>Add feed</button>
        </form>}
        <h2>Quick reminders</h2>
        <textarea rows="4" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Call the dentist. Bins go out tonight." />
        <h2>Past briefings</h2>
        {past.map(b => <button className="past" key={b.created} disabled={busy}
          onClick={() => { audio.current.pause(); audio.current.removeAttribute('src'); setSrc(''); setTime(0); setLength(0); setShow(b); }}>
          {b.date}, {new Date(b.created).toLocaleTimeString([], { timeStyle: 'short' })}</button>)}
      </aside>
      <article>
        <h2>Show notes</h2>
        {!show && <p>Your transcript and sources will appear here.</p>}
        {show && <>
          {!src && <button disabled={busy} onClick={() => run(() => voice(show))}>Record audio</button>}
          {show.segments.map((s, i) => (<div key={i}>
            {s.section !== show.segments[i - 1]?.section && <h3>{s.section}</h3>}
            <p>{show.duo && <b>{s.speaker}: </b>}{s.text}</p>
          </div>))}
          <h3>Sources</h3>
          <ul>{show.links.map((l, i) => <li key={i}>{/^https?:/.test(l.link) ? <a href={l.link} target="_blank" rel="noreferrer">{l.title}</a> : l.title} ({l.source})</li>)}</ul>
        </>}
      </article>
    </div>
  </main>);
}
