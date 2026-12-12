/** When a vote closes, in the reader's own clock: "Fri 31 Oct, 14:00". */
export function closesWords(iso: string): string {
  const at = new Date(iso);
  return `${at.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}
