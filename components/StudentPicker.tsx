'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

export default function StudentPicker({ onPick }: { onPick: (s: any) => void }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<any[]>([]);
  useEffect(() => {
    const t = setTimeout(async () => {
      const s = q.trim().replace(/[%,()]/g, '');
      if (s.length < 2) { setResults([]); return; }
      const { data } = await supabase.from('students')
        .select('id,admission_no,name,section,is_hosteller,classes(name)')
        .or(`name.ilike.%${s}%,admission_no.ilike.%${s}%`).limit(15);
      setResults(data || []);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div>
      <input placeholder="Search by name or admission number" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: '100%' }} />
      {results.length > 0 && (
        <div className="card" style={{ marginTop: 4 }}>
          {results.map((s) => (
            <div key={s.id} className="pick" onClick={() => { onPick(s); setQ(''); setResults([]); }}>
              <strong>{s.name}</strong> <span className="muted">#{s.admission_no} · {s.classes?.name} {s.section || ''}{s.is_hosteller ? ' · Hostel' : ''}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
