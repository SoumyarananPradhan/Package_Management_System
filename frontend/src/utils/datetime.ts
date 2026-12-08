const indiaDateTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Kolkata",
  timeZoneName: "short",
});

export function formatTimestamp(timestamp: string): string {
  return indiaDateTimeFormatter.format(new Date(timestamp));
}
