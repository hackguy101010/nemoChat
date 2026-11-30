const dayMs = 86400000;

function localClock(zone) {
  const format = new Intl.DateTimeFormat('en-GB', {
    timeZone:zone, calendar:'iso8601', numberingSystem:'latn', hourCycle:'h23',
    year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit'
  });
  return instant => {
    const parts = Object.fromEntries(format.formatToParts(instant).map(part => [part.type, part.value]));
    return Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
  };
}

// Compare calendar times in the plan's zone. A repeated hour runs once, at its first
// occurrence. A wall time skipped by the spring clock change has no occurrence.
export function nextOccurrence(mask, time, zone, after) {
  const wallTime = localClock(zone);
  const localDay = Math.floor(wallTime(after) / dayMs) * dayMs;
  const [hour, minute] = time.split(':').map(Number);
  for (let day = localDay; day <= localDay + 15 * dayMs; day += dayMs) {
    const weekday = (new Date(day).getUTCDay() + 6) % 7;
    if (!(mask & (1 << weekday))) continue;
    const target = day + (hour * 60 + minute) * 60000;
    const offsets = [target - dayMs, target + dayMs].map(at => wallTime(at) - at);
    const candidates = [...new Set(offsets)].map(offset => target - offset)
      .filter(at => wallTime(at) === target);
    const first = Math.min(...candidates);
    if (Number.isFinite(first) && first > after) return first;
  }
  throw new Error('Kein nächster Termin für diesen Zeitplan gefunden.');
}
