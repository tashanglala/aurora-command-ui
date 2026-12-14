function unfoldICS(text) {
  return String(text || "").replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
}

function unescapeICS(value) {
  return String(value || "").replace(/\\n/gi, "\n").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\");
}

function parseICSDate(value) {
  const raw = String(value || "").split(":").pop();
  const match = raw.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2}))?/);
  if (!match) return "";
  const [, y, m, d, hh = "00", mm = "00", ss = "00"] = match;
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}`;
}

export function parseICS(text) {
  const events = [];
  let current = null;
  for (const line of unfoldICS(text)) {
    if (line === "BEGIN:VEVENT") current = {};
    else if (line === "END:VEVENT" && current) {
      if (current.summary) events.push({
        id: current.uid || `${current.summary}-${current.start}`,
        title: unescapeICS(current.summary), start: parseICSDate(current.start),
        location: unescapeICS(current.location), description: unescapeICS(current.description),
      });
      current = null;
    } else if (current) {
      const split = line.indexOf(":");
      if (split > 0) current[line.slice(0, split).split(";")[0].toLowerCase()] = line.slice(split + 1);
    }
  }
  return events.sort((a, b) => (a.start || "9999").localeCompare(b.start || "9999")).slice(0, 100);
}

export async function fetchCalendarFeed(url, signal) {
  if (!/^https?:\/\//i.test(url || "")) throw new Error("Use an HTTPS calendar feed URL.");
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Calendar feed returned ${response.status}.`);
  return parseICS(await response.text());
}
