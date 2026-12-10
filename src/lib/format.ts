/**
 * Purpose: locale-safe display helpers: formatMinutes and formatDuration render
 * elapsed/planned time; todayLocal creates a local YYYY-MM-DD key; prettyDate
 * renders date-only values without UTC day shifting.
 * Connected files: imported by src/App.tsx and calendar/planner feature screens;
 * it has no Tauri or database dependency.
 */
export function formatMinutes(minutes: number): string {
  if (!minutes) return '—';
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return hours ? `${hours}h ${remaining ? `${remaining}m` : ''}`.trim() : `${remaining}m`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return [hours, minutes, secs].map((value) => String(value).padStart(2, '0')).join(':');
}

export function todayLocal(): string {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function prettyDate(value: string | null | undefined): string {
  if (!value) return 'No target date';
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}
