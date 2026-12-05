'use client';
export default function YearSelect({ years, yearId, setYearId }: any) {
  return (
    <select value={yearId} onChange={(e) => setYearId(e.target.value)}>
      {years.map((y: any) => <option key={y.id} value={y.id}>{y.name}</option>)}
    </select>
  );
}
