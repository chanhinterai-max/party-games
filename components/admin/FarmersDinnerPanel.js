'use client';
import { useEffect, useState } from 'react';
import { api } from '../api';

export default function FarmersDinnerPanel() {
  const [d, setD] = useState(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { api('/api/admin/farmers-dinner').then(setD).catch((e) => setMsg(e.message)); }, []);
  if (!d) return <section className="panel"><h3>🏹 Hunter&apos;s Ree Ree Khao San</h3><p className="count">{msg || 'Loading…'}</p></section>;
  async function save(next = d) {
    setMsg('');
    try {
      const r = await api('/api/admin/farmers-dinner', { method: 'PUT', body: { enabled: !!next.enabled, multiplier: Number(next.multiplier) } });
      setD({ ...d, ...r }); setMsg('Saved ✓');
    } catch (e) { setMsg(e.message); }
  }
  const mult = d.multiplier === '' ? 1.5 : Number(d.multiplier);
  return (
    <section className="panel" data-section="farmers-dinner">
      <h3>🏹 Hunter&apos;s Ree Ree Khao San — advanced-player perk (hidden)</h3>
      <p className="count">A signed-in advanced player or admin gets this stamina and speed multiplier. Everyone else plays at 1.0×. Other players are not shown who has it.</p>
      <label className="field">
        <input type="checkbox" checked={!!d.enabled} data-fd-admin-enabled onChange={(e) => setD({ ...d, enabled: e.target.checked })} /> Perk on
      </label>
      <label className="field" style={{ marginTop: 10 }}>Multiplier: <b data-fd-admin-mult-val>{mult.toFixed(1)}×</b>
        <input type="range" min={1} max={2} step={0.1} value={mult} data-fd-admin-mult
          onChange={(e) => setD({ ...d, multiplier: Number(e.target.value) })} style={{ width: '100%' }} />
      </label>
      <div className="row-tight" style={{ gap: 8, marginTop: 10 }}>
        <button className="btn btn-primary" data-act="save-fd-perk" onClick={() => save()}>Save</button>
        <button className="small-btn" data-act="reset-fd-perk" onClick={() => { const n = { ...d, enabled: true, multiplier: 1.5 }; setD(n); save(n); }}>Reset to defaults (on, 1.5×)</button>
      </div>
      {msg && <p className="count" data-fd-admin-msg>{msg}</p>}
    </section>
  );
}
