// 学校在福建,日期一律按北京时间(Asia/Shanghai)算,不受查看设备时区影响
export function shanghaiToday(d: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function dateParts(ymd: string): { y: number; m: number; d: number } | null {
  const [y, m, d] = ymd.split('-').map(Number);
  return y && m && d ? { y, m, d } : null;
}

export function formatCnDateShort(ymd: string): string {
  const p = dateParts(ymd);
  if (!p) return ymd;
  const week = ['日', '一', '二', '三', '四', '五', '六'][new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()];
  return `${p.m}月${p.d}日 星期${week}`;
}

export function formatCnDate(ymd: string): string {
  const p = dateParts(ymd);
  if (!p) return ymd;
  return `${p.y}年${formatCnDateShort(ymd)}`;
}

export function previousDay(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

export function shanghaiClock(d: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  return `${get('hour')}:${get('minute')}:${get('second')}`;
}

export function formatCnTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  return `${get('hour')}:${get('minute')}`;
}
