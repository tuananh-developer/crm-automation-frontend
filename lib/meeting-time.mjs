export function toLocalDateTimeInputValue(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return [
    date.getFullYear(),
    "-",
    pad(date.getMonth() + 1),
    "-",
    pad(date.getDate()),
    "T",
    pad(date.getHours()),
    ":",
    pad(date.getMinutes()),
  ].join("");
}

export function isFutureMeetingTime(value, now = new Date()) {
  if (!value) return false;
  const parsed = new Date(value);
  return !Number.isFinite(parsed.getTime()) || parsed.getTime() > now.getTime();
}
