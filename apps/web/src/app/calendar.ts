const DAY_MS = 86_400_000;
/** An exchange can hold a withdrawal to a new address for a day or more. */
const DAYS_BEFORE = 3;

const stamp = (time: number) => new Date(time).toISOString().replace(/[-:]|\.\d+/g, "");

/** A reminder for the phone's or computer's own calendar, so no email has to be kept for it. */
export function reminderOf(address: string, depositBefore: string, now = Date.now()): string {
  const end = Date.parse(depositBefore);
  const start = Math.max(end - DAYS_BEFORE * DAY_MS, now + 60_000);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//bowrn//wallet//EN",
    "BEGIN:VEVENT",
    `UID:${address}-${end}@bowrn`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(start + 1_800_000)}`,
    "SUMMARY:Send USDC to your bowrn address",
    "DESCRIPTION:It closes if nothing arrives. Exchanges can take days\\, so send it now.",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:Send USDC to your bowrn address",
    "TRIGGER:PT0M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(lines.join("\r\n"))}`;
}
