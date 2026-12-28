'use client';
import { useEffect, useState } from 'react';
import { api } from '../api';

const ICON_LABEL = { gourd: '🍐 Gourd', crab: '🦀 Crab', fish: '🐟 Fish', tiger: '🐯 Tiger', chicken: '🐓 Chicken', prawn: '🦐 Prawn' };

// Admin-only: hidden advanced-player perk for Nam Tao Pu Pla (favoured icon + chance). Not shown to players.
export default function NamTaoPanel() {
  const [d, setD] = useState(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { api('/api/admin/nam-tao').then(setD).catch((e) => setMsg(e.message)); }, []);
  if (!d) return <section className="panel"><h3>🎲 Nam Tao Pu Pla</h3><p className="count">{msg || 'Loading…'}</p></section>;
  async function save(next = d) {
    setMsg('');
    try {
      const r = await api('/api/admin/nam-tao', { method: 'PUT', body: { icon: next.icon, chance: Number(next.chance) } });
      setD({ ...d, ...r }); setMsg('Saved ✓');
    } catch (e) { setMsg(e.message); }
  }
  const chance = d.chance === '' ? 70 : Number(d.chance);
  return (
    <section className="panel" data-section="nam-tao">
      <h3>🎲 Nam Tao Pu Pla — advanced-player perk (hidden)</h3>
      <p className="count">When a signed-in advanced player or admin rolls as their own player, the chance that at least one of the 3 dice shows the favoured icon. Everyone else gets fair dice (about 42%). 42% or lower = fair.</p>
      <div className="label">Favoured icon</div>
      <div className="row-tight" style={{ flexWrap: 'wrap', gap: 6 }} data-ntp-admin-icons>
        {(d.icons || Object.keys(ICON_LABEL)).map((id) => (
          <button key={id} type="button" className={`small-btn ${d.icon === id ? 'on' : ''}`} aria-pressed={d.icon === id}
            data-ntp-admin-icon={id} onClick={() => setD({ ...d, icon: id })}>{ICON_LABEL[id] || id}</button>
        ))}
      </div>
      <label className="field" style={{ marginTop: 10 }}>Chance at least one favoured icon appears: <b data-ntp-admin-chance-val>{chance}%</b>{chance <= 42 ? ' (fair)' : ''}
        <input type="range" min={0} max={100} step={1} value={chance} data-ntp-admin-chance
          onChange={(e) => setD({ ...d, chance: Number(e.target.value) })} style={{ width: '100%' }} />
        <input className="input" type="number" min={0} max={100} name="nam-tao-chance" value={d.chance}
          onChange={(e) => setD({ ...d, chance: e.target.value === '' ? '' : Number(e.target.value) })} />
      </label>
      <div className="row-tight" style={{ gap: 8, marginTop: 10 }}>
        <button className="btn btn-primary" data-act="save-nam-tao" onClick={() => save()}>Save</button>
        <button className="small-btn" data-act="reset-nam-tao" onClick={() => { const n = { ...d, icon: 'prawn', chance: 70 }; setD(n); save(n); }}>Reset to defaults (Prawn, 70%)</button>
      </div>
      {msg && <p className="count" data-nam-tao-msg>{msg}</p>}
    </section>
  );
}
