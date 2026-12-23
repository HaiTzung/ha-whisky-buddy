// Passive illustrations inspired by the firmware/web face geometry.
// No device requests, click handlers or user-provided SVG markup.
export const FACE_STYLES = ["classic", "cat", "robot", "minimal"];
export const FACE_MOODS = ["normal", "happy", "sleepy", "surprised", "suspicious", "love"];
export const JOKES = [
  "Mein Whisky hat mehr Jahre im Fass verbracht als ich im Fitnessstudio. Er hat die bessere Figur.",
  "Ich rieche Eiche, Vanille und einen Hauch von … Moment. Das ist der Kuchen neben dem Laptop.",
  "Blindverkostung heißt: Erst urteilen, dann aufs Etikett schauen. Wie beim Online-Dating.",
  "Dieser Whisky ist rauchig. Sehr rauchig. Hat jemand das Lagerfeuer mit abgefüllt?",
  "Die Probe ist anonym. Mein Gesicht leider nicht. Zoom hat meine Bewertung schon gespeichert.",
  "Der Abgang ist lang. Sehr lang. Fast so lang wie die Suche nach dem Zoom-Mikrofon.",
  "Ein Hauch von Birne, ein bisschen Honig … Meine Nase schreibt gerade die Einkaufsliste.",
  "Mein Whisky-Buddy hat keine Geschmacksnerven. Dafür urteilt er nicht über meine Notizen.",
  "Whisky reift im Fass. Ich reife auf dem Sofa. Wir haben beide ein ausgeprägtes Profil.",
  "Notiz: schön süß, würzig, etwas Rauch. Oder kurz: äußerst gemütlich.",
  'Der Gastgeber sagt: „Bitte das Glas schwenken.“ Nicht den Laptop, Papa. Nicht den Laptop.',
  "Ist das Torf oder Rauch? Ist das Eiche oder Nuss? Meine Nase möchte erst mal die Antwortmöglichkeiten.",
];

export function jokeForDay(seed, day, index) {
  if (Number.isInteger(index)) return JOKES[index % JOKES.length];
  let hash = 0;
  for (const char of `${seed}|${day}`) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return JOKES[hash % JOKES.length];
}

export function validateFaceConfig(config) {
  if (config.face_style !== undefined && !FACE_STYLES.includes(config.face_style)) throw new Error("face_style: classic, cat, robot oder minimal.");
  if (config.face_mood !== undefined && !FACE_MOODS.includes(config.face_mood)) throw new Error(`face_mood: ${FACE_MOODS.join(", ")}.`);
  for (const key of ["show_face", "show_joke", "animate_face", "rotate_expressions", "rotate_jokes"]) {
    if (config[key] !== undefined && typeof config[key] !== "boolean") throw new Error(`${key} muss true oder false sein.`);
  }
  if (config.joke !== undefined && typeof config.joke !== "string") throw new Error("joke muss Text sein.");
  if (config.joke_index !== undefined && (!Number.isInteger(config.joke_index) || config.joke_index < 0)) throw new Error("joke_index muss eine nichtnegative ganze Zahl sein.");
  if (config.rotation_interval !== undefined && (!Number.isFinite(config.rotation_interval) || config.rotation_interval < 3 || config.rotation_interval > 300)) throw new Error("rotation_interval muss zwischen 3 und 300 Sekunden liegen.");
}

export function decorationFrame(config, seed, day, step) {
  const initialMood = config.face_mood || "happy";
  const mood = config.rotate_expressions === false ? initialMood : FACE_MOODS[(FACE_MOODS.indexOf(initialMood) + step) % FACE_MOODS.length];
  const initialJoke = jokeForDay(seed, day, config.joke_index);
  const joke = config.joke ?? (config.rotate_jokes === false || config.joke_index !== undefined
    ? initialJoke : JOKES[(JOKES.indexOf(initialJoke) + step) % JOKES.length]);
  return { ...config, face_mood: mood, joke };
}

export function faceShapes(style = "classic", mood = "happy") {
  const shapes = [["rect", { x: 0, y: 0, width: 320, height: 172, rx: 22, fill: "#080b10" }]];
  const add = (tag, attrs) => shapes.push([tag, attrs]);
  if (style === "cat") {
    for (const x of [105, 215]) {
      add("path", { d: `M ${x - 45} 45 L ${x - 33} 4 L ${x + 4} 40 Z`, fill: "#fff" });
      add("path", { d: `M ${x - 35} 35 L ${x - 30} 15 L ${x - 12} 33 Z`, fill: "#ff7896" });
    }
    add("ellipse", { cx: 160, cy: 108, rx: 6, ry: 5, fill: "#ff7896" });
    for (const side of [-1, 1]) for (const y of [108, 118]) add("path", { d: `M ${160 + side * 110} ${y} L ${160 + side * 143} ${y - 6}`, stroke: "#a2aab6", "stroke-width": 2 });
  }
  for (const [index, x] of [105, 215].entries()) {
    const eyeStart = shapes.length;
    const w = style === "minimal" ? 48 : mood === "surprised" ? 74 : 90;
    const h = mood === "sleepy" ? 24 : mood === "suspicious" && index === 0 ? 45 : mood === "surprised" ? 104 : 86;
    const y = 80 - h / 2;
    if (style === "robot") add("rect", { x: x - w / 2 - 5, y: y - 5, width: w + 10, height: h + 10, rx: 5, fill: "#91a0b5" });
    add("rect", { x: x - w / 2, y, width: w, height: h, rx: style === "robot" ? 3 : style === "cat" ? 28 : Math.min(16, h / 2), fill: "#fff" });
    if (style !== "minimal" && mood !== "sleepy") {
      add("ellipse", { cx: x, cy: 80, rx: style === "cat" ? 8 : 18, ry: mood === "surprised" ? 23 : 18, fill: "#080b10" });
      add("circle", { cx: x - 6, cy: 74, r: 4, fill: "#fff" });
    }
    if (style === "robot") for (let sy = y + 5; sy < y + h; sy += 6) add("path", { d: `M ${x - w / 2} ${sy} h ${w}`, stroke: "#080b10", "stroke-width": 1 });
    for (let i = eyeStart; i < shapes.length; i++) shapes[i][1]["data-eye"] = index;
  }
  if (["happy", "love"].includes(mood)) {
    for (const x of [70, 250]) add("ellipse", { cx: x, cy: 128, rx: 13, ry: 8, fill: "#ff7896", opacity: .85 });
    add("path", { d: "M 148 143 Q 160 162 172 143", fill: "none", stroke: "#fff", "stroke-width": 3, "stroke-linecap": "round" });
  } else if (mood === "surprised") add("ellipse", { cx: 160, cy: 147, rx: 8, ry: 10, fill: "none", stroke: "#fff", "stroke-width": 3 });
  else add("path", { d: "M 148 147 h 24", stroke: "#fff", "stroke-width": 3, "stroke-linecap": "round" });
  if (mood === "love") add("path", { d: "M 267 28 C 248 13 245 40 267 52 C 289 40 286 13 267 28 Z", fill: "#ff7896" });
  return shapes;
}

export function createFace(config = {}) {
  const style = config.face_style || "classic", mood = config.face_mood || "happy";
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 320 172");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Whisky-Buddy-Gesicht — dekorative Illustration");
  svg.setAttribute("class", "buddy-face");
  svg.setAttribute("data-animate", String(config.animate_face !== false));
  svg.setAttribute("data-mood", mood);
  const features = document.createElementNS("http://www.w3.org/2000/svg", "g");
  features.setAttribute("class", "buddy-features");
  const eyes = new Map();
  for (const [index, [tag, attrs]] of faceShapes(style, mood).entries()) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    if (index === 0) svg.append(node);
    else if (attrs["data-eye"] !== undefined) {
      const eyeIndex = attrs["data-eye"];
      if (!eyes.has(eyeIndex)) {
        const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
        group.setAttribute("class", "buddy-eye");
        group.setAttribute("style", `transform-origin:${eyeIndex === 0 ? 105 : 215}px 80px`);
        features.append(group);
        eyes.set(eyeIndex, group);
      }
      eyes.get(eyeIndex).append(node);
    } else features.append(node);
  }
  svg.append(features);
  return svg;
}
