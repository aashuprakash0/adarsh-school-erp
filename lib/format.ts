export const inr = (n: any) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(n || 0));

export const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

// Today's date in India as YYYY-MM-DD (matches today_ist() in the database)
export const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export const monthLabel = (isoDate: string) => {
  const [y, m] = isoDate.split('-').map(Number);
  return `${MONTHS[m - 1].slice(0, 3)} ${y}`;
};
