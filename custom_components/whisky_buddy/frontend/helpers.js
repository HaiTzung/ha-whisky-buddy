// Pure presentation helpers, also exercised with node --test.
export const CATEGORIES = {
  nose: "Nase", taste: "Geschmack", sweetness: "Süße", smoke: "Rauch",
  spice: "Würze", bite: "Alkoholschärfe", overall: "Gesamt",
};

export function title(sample) {
  return typeof sample.name === "string" && sample.name.trim()
    ? sample.name.trim() : `Probe ${sample.sample}`;
}

export function rating(value) {
  return value === null || value === undefined ? "Nicht bewertet" : `${value} / 5`;
}

export function timestamp(value, timeZone) {
  if (value === null || value === undefined) return "Unbekannt";
  return new Intl.DateTimeFormat("de-DE", {
    dateStyle: "medium", timeStyle: "short", timeZone,
  }).format(new Date(value * 1000));
}

export function dayLabel(day) {
  if (!day) return "Datum unbekannt";
  const [year, month, date] = day.split("-");
  return `${date}.${month}.${year}`;
}

export function groups(items) {
  const result = new Map();
  for (const item of items) {
    const key = item.creation_day;
    if (!result.has(key)) result.set(key, []);
    result.get(key).push(item);
  }
  return result;
}
