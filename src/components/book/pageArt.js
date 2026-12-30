/**
 * Everything printed or written on the 3D book, drawn on 2D canvases with the
 * site's own fonts. The book is an object, so its colours are the same in both
 * themes, like .hardcover and .register-label in index.css.
 */
const PAPER = "#fcfdff";
const RULE = "#d3dff4";
const RED = "#c8283c";
const PRINT = "#13285f";
const TEXT = "#1a2133";
const SOFT = "#4e5a73";
const PEN = "#1d3f9e";

const SLAB = '"Zilla Slab", Rockwell, Georgia, serif';
const SANS = '"Public Sans", system-ui, sans-serif';
const HAND = 'Kalam, "Segoe Print", cursive';

/** Waits for the fonts, but not for long: the book is drawn with fallbacks if they are blocked. */
export const loadFonts = () => {
  if (!document.fonts || !document.fonts.load) return Promise.resolve();
  const wanted = [`700 40px ${SLAB}`, `600 40px ${SLAB}`, `600 40px ${SANS}`, `500 40px ${SANS}`, `400 40px ${HAND}`];
  return Promise.race([
    Promise.all(wanted.map((font) => document.fonts.load(font))).catch(() => {}),
    new Promise((resolve) => { setTimeout(resolve, 2500); }),
  ]);
};

const canvasOf = (width, height) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return [canvas, canvas.getContext("2d")];
};

const write = (ctx, text, x, y, font, color, align = "left") => {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
};

/* ---- the label on the cover ---- */

export const LABEL_SIZE = [900, 1180];

/**
 * `lines` is { project, name }, each { text, ink }: ink 0 is not written yet,
 * 1 is complete, and between them the pen is part way through the word.
 */
export const paintLabel = (canvas, lines) => {
  const [w, h] = LABEL_SIZE;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = RED;
  ctx.lineWidth = 7;
  ctx.strokeRect(50, 50, w - 100, h - 100);
  ctx.lineWidth = 4;
  ctx.strokeRect(66, 66, w - 132, h - 132);

  write(ctx, "Final year", w / 2, 232, `700 112px ${SLAB}`, PRINT, "center");
  write(ctx, "project file", w / 2, 350, `700 112px ${SLAB}`, PRINT, "center");

  const dotted = (from, y) => {
    ctx.strokeStyle = "#5c6f9e";
    ctx.lineWidth = 4;
    ctx.setLineDash([4, 8]);
    ctx.beginPath();
    ctx.moveTo(from, y);
    ctx.lineTo(w - 112, y);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  const penned = ({ text = "", ink = 0 }, x, y, size) => {
    if (!text || ink <= 0) return;
    ctx.save();
    ctx.font = `400 ${size}px ${HAND}`;
    const room = w - 132 - x;
    const wide = ctx.measureText(text).width;
    if (wide > room) ctx.font = `400 ${Math.floor((size * room) / wide)}px ${HAND}`;
    ctx.beginPath();
    ctx.rect(x - 8, y - size * 1.2, (Math.min(wide, room) + 16) * ink, size * 1.8);
    ctx.clip();
    ctx.fillStyle = PEN;
    ctx.textAlign = "left";
    ctx.fillText(text, x, y);
    ctx.restore();
  };

  const label = `500 46px ${SANS}`;
  write(ctx, "Project", 112, 520, label, PRINT);
  dotted(296, 528);
  dotted(296, 648);
  penned(lines.project || {}, 306, 514, 100);
  write(ctx, "Name", 112, 770, label, PRINT);
  dotted(258, 778);
  penned(lines.name || {}, 266, 766, 92);
  write(ctx, "Year", 112, 890, label, PRINT);
  dotted(228, 898);
  write(ctx, "College", 112, 1010, label, PRINT);
  dotted(300, 1018);

  // the scooped corners of a stationery label
  ctx.globalCompositeOperation = "destination-out";
  [[0, 0], [w, 0], [0, h], [w, h]].forEach(([x, y]) => {
    ctx.beginPath();
    ctx.arc(x, y, 58, 0, 2 * Math.PI);
    ctx.fill();
  });
  ctx.globalCompositeOperation = "source-over";
};

/* ---- the pages ---- */

const PAGE = [1024, 1448];
const LEFT = 190;
const BODY = `500 45px ${SANS}`;

const tick = (ctx, x, y) => {
  ctx.strokeStyle = PEN;
  ctx.lineWidth = 9;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(x - 2, y - 4);
  ctx.quadraticCurveTo(x + 10, y + 6, x + 17, y + 17);
  ctx.quadraticCurveTo(x + 30, y - 14, x + 58, y - 42);
  ctx.stroke();
};

const box = (ctx, x, y) => {
  ctx.strokeStyle = SOFT;
  ctx.lineWidth = 4;
  ctx.strokeRect(x, y - 34, 40, 40);
};

const title = (ctx, text) => write(ctx, text, LEFT, 158, `700 84px ${SLAB}`, PRINT);

const DRAW = {
  blank: () => {},
  goals: (ctx) => {
    title(ctx, "My goals");
    [["Job I want", "Machine Learning Engineer"], ["Time I have", "1 semester (14 weeks)"], ["I enjoy", "Web apps, Data science"], ["I study in", "4th Year"]]
      .forEach(([label, answer], i) => {
        write(ctx, label, LEFT, 312 + i * 272, `600 42px ${SANS}`, SOFT);
        write(ctx, answer, LEFT, 414 + i * 272, `400 68px ${HAND}`, PEN);
      });
  },
  skills: (ctx) => {
    title(ctx, "My skills");
    [["Python", "Intermediate"], ["Java", "Beginner"], ["Web development", "Intermediate"], ["Machine learning", "Beginner"]]
      .forEach(([skill, level], i) => {
        write(ctx, skill, LEFT, 346 + i * 170, `600 46px ${SANS}`, TEXT);
        write(ctx, level, 972, 350 + i * 170, `400 62px ${HAND}`, PEN, "right");
      });
    write(ctx, "AI/ML areas", LEFT, 1090, `600 48px ${SANS}`, TEXT);
    write(ctx, "Computer Vision", LEFT, 1212, `400 86px ${HAND}`, PEN);
  },
  ideas: (ctx) => {
    title(ctx, "3 ideas for me");
    [["Helmet Check", "Spots riders without a", "helmet in road videos"], ["Crop Doctor", "Finds leaf disease from", "a phone photo"], ["Sign Reader", "Turns hand signs into", "text on a phone"]]
      .forEach(([name, one, two], i) => {
        write(ctx, name, LEFT + 40, 356 + i * 350, `700 66px ${SLAB}`, PRINT);
        write(ctx, one, LEFT + 40, 432 + i * 350, BODY, TEXT);
        write(ctx, two, LEFT + 40, 490 + i * 350, BODY, TEXT);
      });
    // the chosen one, circled twice in red pen
    ctx.strokeStyle = RED;
    ctx.lineWidth = 7;
    [[0, 0, 0.02], [6, -8, -0.03]].forEach(([dx, dy, tilt]) => {
      ctx.beginPath();
      ctx.ellipse(548 + dx, 764 + dy, 386, 150, tilt, 0.4, 0.4 + 2 * Math.PI);
      ctx.stroke();
    });
  },
  chosen: (ctx) => {
    title(ctx, "Crop Doctor");
    write(ctx, "Finds leaf disease from a phone photo", LEFT, 262, BODY, TEXT);
    write(ctx, "and tells the farmer what to do.", LEFT, 324, BODY, TEXT);
    write(ctx, "Why it fits me", LEFT, 486, `700 58px ${SLAB}`, PRINT);
    ["I know Python", "I like Computer Vision", "I can finish in 14 weeks"].forEach((line, i) => {
      tick(ctx, LEFT, 590 + i * 122);
      write(ctx, line, LEFT + 92, 602 + i * 122, `400 66px ${HAND}`, PEN);
    });
    write(ctx, "Tools", LEFT, 1034, `700 58px ${SLAB}`, PRINT);
    write(ctx, "PyTorch, FastAPI, React", LEFT, 1114, BODY, TEXT);
    write(ctx, "Difficulty", LEFT, 1244, `700 58px ${SLAB}`, PRINT);
    write(ctx, "Medium", LEFT, 1324, BODY, TEXT);
  },
  learn: (ctx) => {
    title(ctx, "Learn first");
    [["How a CNN sees", "an image", true], ["Making more photos", "from a few", true], ["Serving a model", "with FastAPI", false]]
      .forEach(([one, two, done], i) => {
        const y = 366 + i * 300;
        box(ctx, LEFT, y);
        if (done) tick(ctx, LEFT + 2, y - 8);
        write(ctx, one, LEFT + 90, y, `600 50px ${SANS}`, TEXT);
        write(ctx, two, LEFT + 90, y + 66, `600 50px ${SANS}`, TEXT);
      });
  },
  plan: (ctx) => {
    title(ctx, "Weekly plan");
    [["Weeks 1–2", "Collect leaf photos", true], ["Weeks 3–6", "Train the model", true], ["Weeks 7–9", "Build the API", false], ["Weeks 10–12", "Build the app", false], ["Weeks 13–14", "Test, write the report", false]]
      .forEach(([weeks, work, done], i) => {
        const y = 326 + i * 222;
        write(ctx, weeks, LEFT, y - 44, `600 38px ${SANS}`, SOFT);
        box(ctx, LEFT, y + 28);
        if (done) tick(ctx, LEFT + 2, y + 20);
        write(ctx, work, LEFT + 74, y + 28, `700 62px ${SLAB}`, PRINT);
      });
  },
};

/** A ruled page. `side` is where it lies in the open book, so the shade falls in the gutter. */
export const paintPage = (name, side) => {
  const [w, h] = PAGE;
  const [canvas, ctx] = canvasOf(w, h);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = RULE;
  for (let y = 206; y < h - 40; y += 62) ctx.fillRect(0, y, w, 2);
  ctx.fillStyle = RED;
  ctx.fillRect(136, 0, 3, h);
  ctx.fillRect(146, 0, 3, h);
  DRAW[name](ctx);

  const shade = side === "right" ? ctx.createLinearGradient(0, 0, 230, 0) : ctx.createLinearGradient(w, 0, w - 230, 0);
  shade.addColorStop(0, "rgb(19 34 78 / 0.42)");
  shade.addColorStop(0.3, "rgb(19 34 78 / 0.13)");
  shade.addColorStop(1, "rgb(19 34 78 / 0)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);
  return canvas;
};

/* ---- cloth, page edges and the gilt on the spine ---- */

/** The weave as grey light and shade: it tints the cloth and doubles as its bump map. */
export const paintWeave = () => {
  const [canvas, ctx] = canvasOf(128, 128);
  // the same threads on every visit
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let y = 0; y < 32; y += 1) {
    for (let x = 0; x < 32; x += 1) {
      const over = (x + y) % 2 === 0;
      const light = Math.round((over ? 226 : 178) + random() * 28);
      ctx.fillStyle = `rgb(${light} ${light} ${light})`;
      ctx.fillRect(x * 4, y * 4, 4, 4);
      ctx.fillStyle = "rgb(0 0 0 / 0.16)";
      if (over) ctx.fillRect(x * 4, y * 4 + 3, 4, 1);
      else ctx.fillRect(x * 4 + 3, y * 4, 1, 4);
    }
  }
  return canvas;
};

export const paintEdges = () => {
  const [canvas, ctx] = canvasOf(8, 256);
  let seed = 11;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let y = 0; y < 256; y += 1) {
    const light = Math.round(206 + random() * 46);
    ctx.fillStyle = `rgb(${light} ${light + 2} ${Math.min(255, light + 8)})`;
    ctx.fillRect(0, y, 8, 1);
  }
  return canvas;
};

/** How gold foil looks from every side, as a picture of a gold ball. It stands in for real reflections. */
export const paintGold = () => {
  const [canvas, ctx] = canvasOf(128, 128);
  const foil = ctx.createLinearGradient(0, 40, 128, 88);
  [
    [0, "#7a5212"], [0.2, "#c08a2c"], [0.36, "#fff3c9"], [0.46, "#efc466"], [0.62, "#c48f33"], [0.8, "#f8dd98"], [1, "#8f6420"],
  ].forEach(([at, colour]) => foil.addColorStop(at, colour));
  ctx.fillStyle = foil;
  ctx.fillRect(0, 0, 128, 128);
  return canvas;
};

/** Where the gold leaf is: white on black, used as an alpha map. */
export const paintGilt = () => {
  const [canvas, ctx] = canvasOf(256, 1536);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, 256, 1536);
  ctx.fillStyle = "#fff";
  [70, 92, 300, 1236, 1444, 1466].forEach((y) => ctx.fillRect(0, y, 256, 8));
  ctx.translate(128, 768);
  ctx.rotate(Math.PI / 2);
  ctx.textBaseline = "middle";
  write(ctx, "Final year project", 0, 4, `700 98px ${SLAB}`, "#fff", "center");
  return canvas;
};
