// Formateadores es-CO compartidos por UI y chatbot. Las fechas llegan como hora local
// "YYYY-MM-DD HH:mm:ss" (Colombia), así que se formatean sin conversión de zona.

const intFmt = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });
const compactFmt = new Intl.NumberFormat("es-CO", { notation: "compact", maximumFractionDigits: 1 });

export const DOW_SHORT = ["", "lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export function formatInt(n: number | null | undefined): string {
  return n === null || n === undefined || Number.isNaN(n) ? "—" : intFmt.format(n);
}

export function formatCompact(n: number | null | undefined): string {
  return n === null || n === undefined || Number.isNaN(n) ? "—" : compactFmt.format(n);
}

export function formatPct(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return `${n.toLocaleString("es-CO", { minimumFractionDigits: digits, maximumFractionDigits: digits })} %`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return "—";
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const rs = s % 60;
  if (m < 60) return rs ? `${m} min ${rs} s` : `${m} min`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return rm ? `${h} h ${rm} min` : `${h} h`;
}

function parts(local: string) {
  const [d, t = "00:00:00"] = local.split(/[ T]/);
  const [y, mo, da] = d.split("-").map(Number);
  return { y, mo, da, time: t.slice(0, 5), seconds: t.slice(0, 8) };
}

export function isoDow(date: string): number {
  const day = new Date(`${date.slice(0, 10)}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

export function formatDay(date: string, withDow = true): string {
  const { mo, da } = parts(date);
  const base = `${da} ${MONTHS[mo - 1]}`;
  return withDow ? `${DOW_SHORT[isoDow(date)]} ${base}` : base;
}

export function formatDateTime(local: string | null | undefined): string {
  if (!local) return "—";
  const { time } = parts(local);
  return `${formatDay(local)} · ${time}`;
}

export function formatTime(local: string, withSeconds = false): string {
  const p = parts(local);
  return withSeconds ? p.seconds : p.time;
}

export function formatRange(from: string, to: string): string {
  if (from === to) return formatDay(from);
  return `${formatDay(from, false)} – ${formatDay(to, false)} ${parts(to).y}`;
}
