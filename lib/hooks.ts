'use client';
import { useEffect, useState } from 'react';
import { supabase } from './supabase';

export function useYears() {
  const [years, setYears] = useState<any[]>([]);
  const [yearId, setYearId] = useState('');
  useEffect(() => {
    supabase.from('academic_years').select('*').order('start_date', { ascending: false }).then(({ data }) => {
      const list = data || [];
      setYears(list);
      const cur = list.find((y: any) => y.is_current) || list[0];
      if (cur) setYearId(cur.id);
    });
  }, []);
  return { years, yearId, setYearId, year: years.find((y) => y.id === yearId) };
}
