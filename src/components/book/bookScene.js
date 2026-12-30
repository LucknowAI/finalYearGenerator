/**
 * Draws the 3D project book with three.js. BookStage.js loads this file with
 * import(), so three.js never reaches the other pages.
 *
 * Nothing here runs on a timer: a frame is drawn only while something moves,
 * and the loop stops when the book is at rest.
 */
import {
  BackSide, BufferAttribute, BufferGeometry, CanvasTexture, DirectionalLight, DoubleSide, DynamicDrawUsage, FrontSide, Group,
  HemisphereLight, LinearToneMapping, Mesh, MeshLambertMaterial, MeshMatcapMaterial, MeshPhongMaterial,
  PerspectiveCamera, PlaneGeometry, RepeatWrapping, Scene, ShadowMaterial, SRGBColorSpace, VSMShadowMap, WebGLRenderer,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import {
  advance, bookAt, clamp, COLS, coverHinge, createSpring, driftLeaf, LAST_PAGE, leafGrid, leafNormals, leafPlace,
  leafProfile, LEAVES, mix, PAGE_H, PAGE_W, POINTS, ROWS, smooth, THICK, topLeaves,
} from "./bookShape";
import { createWaves } from "./clothWaves";
import { LABEL_SIZE, loadFonts, paintEdges, paintGilt, paintGold, paintLabel, paintPage, paintWeave } from "./pageArt";

const CLOTH = 0x1a3272;
const BOARD = 0.055;
const OVERHANG = 0.07;
const HINGE = 0.06;
const BOARD_W = PAGE_W + OVERHANG - HINGE;
const BOARD_H = PAGE_H + 2 * OVERHANG;

// What is printed on each leaf: [the side seen on the right, the side seen on the left].
const PRINTED = { 0: ["blank", "goals"], 1: ["skills", "blank"], 5: ["blank", "ideas"], 6: ["chosen", "blank"], 10: ["blank", "learn"], 11: ["plan", "blank"] };

// Rotation (x, y, z) at each page of the story. The closed book shows its spine; open, it lies back like on a desk.
const POSES = [[-0.1, 0.52, -0.05], [-0.4, -0.1, 0.015], [-0.45, 0.07, -0.015], [-0.4, -0.05, 0.015], [-0.06, 0.34, -0.035]];

// The cloth reaches past the edges of a wide window. An even wider one stretches it.
const TABLE_W = 15;
const TABLE_H = 6.8;

// With the cover lifted, the book turns its open side to the viewer.
const AJAR_POSE = [-0.14, -0.2, -0.03];

const VIEW_H = 5.5; // world units from top to bottom of the canvas
const FOV = 24;
const DRIFT_S = 2.9;
const FIRST_MOMENT = 0.12; // the opening begins with the sheets already in the air
const AJAR = 0.2; // how far the cover lifts under the pointer
const SHEET_WIND = 1.1; // how hard the drifting sheets, and a hand, press on the cloth
const HAND = 1.1;
const SOLO_WIDTH = 560; // px
const MAX_PIXELS = 3.2e6;
const LOWEST_RATIO = 0.7;
const SHORTEST_FRAME = 10; // ms: a 144 Hz screen gets 72 frames a second, a 60 Hz one all 60

let drifted = false; // the opening plays once per visit

const attribute = (count, size) => new BufferAttribute(new Float32Array(count * size), size);
/** For points that move. */
const movingAttribute = (count, size) => attribute(count, size).setUsage(DynamicDrawUsage);

/** A grid of rows x columns, as two triangles per cell. */
const gridIndex = (rows, cols, offset = 0) => {
  const index = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const a = offset + r * (cols + 1) + c;
      const d = a + cols + 1;
      index.push(a, a + 1, d + 1, a, d + 1, d);
    }
  }
  return index;
};

const nextFrame = () => new Promise((resolve) => { requestAnimationFrame(resolve); });
/** Waits, without holding up the page, until the graphics chip has done everything it was given. */
const chipDone = async (gl) => {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  while (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) await nextFrame();
  gl.deleteSync(fence);
};

export const createBookScene = async (host, { still, dark, wanted }) => {
  await loadFonts();

  // Throws where WebGL would run without a graphics chip: the flat book is better there.
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, failIfMajorPerformanceCaveat: true });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = LinearToneMapping; // keeps the navy as navy; the filmic ones turn it black
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = VSMShadowMap;
  renderer.shadowMap.autoUpdate = false; // see update()
  host.append(renderer.domElement);

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 1, 40);
  camera.position.z = VIEW_H / 2 / Math.tan((FOV * Math.PI) / 360);

  /* ---- textures and materials ---- */
  const textures = [];
  const textureOf = (canvas, colour = true) => {
    const texture = new CanvasTexture(canvas);
    if (colour) texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    textures.push(texture);
    return texture;
  };
  const weave = textureOf(paintWeave());
  weave.wrapS = RepeatWrapping;
  weave.wrapT = RepeatWrapping;
  weave.repeat.set(5, 7);
  const edges = textureOf(paintEdges());
  const cloth = new MeshPhongMaterial({ color: CLOTH, map: weave, specular: 0x232a3c, shininess: 14, side: DoubleSide });
  const edgeMaterial = new MeshLambertMaterial({ map: edges, side: DoubleSide });
  const gilt = new MeshMatcapMaterial({
    matcap: textureOf(paintGold()), alphaMap: textureOf(paintGilt(), false), alphaTest: 0.4, alphaToCoverage: true,
  });
  const papers = {};
  const paper = (name, side) => {
    const key = `${name}-${side}`;
    papers[key] = papers[key] || new MeshLambertMaterial({
      map: textureOf(paintPage(name, side)), side: side === "right" ? FrontSide : BackSide, shadowSide: DoubleSide,
    });
    return papers[key];
  };

  /* ---- the book ---- */
  const book = new Group();
  const body = new Group();
  book.add(body);
  scene.add(book);
  const solid = (geometry, material, parent = body) => {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false; // its points move, so a stored outline would be wrong
    parent.add(mesh);
    return mesh;
  };

  const boardShape = new RoundedBoxGeometry(BOARD_W, BOARD_H, BOARD, 3, 0.022);
  solid(boardShape, cloth).position.set(HINGE + BOARD_W / 2, 0, -THICK - BOARD / 2);
  const cover = new Group();
  body.add(cover);
  solid(boardShape, cloth, cover).position.set(HINGE + BOARD_W / 2, 0, BOARD / 2);

  const labelCanvas = document.createElement("canvas");
  const lines = { project: { text: "", ink: 0, to: "" }, name: { text: "", ink: 0, to: "" } };
  paintLabel(labelCanvas, lines);
  const labelTexture = textureOf(labelCanvas);
  const labelMaterial = new MeshLambertMaterial({ map: labelTexture, alphaTest: 0.5, alphaToCoverage: true });
  const label = new Mesh(new PlaneGeometry(1.52, (1.52 * LABEL_SIZE[1]) / LABEL_SIZE[0]), labelMaterial);
  label.position.set(HINGE + BOARD_W / 2 + 0.02, 0.12, BOARD + 0.004);
  label.receiveShadow = true;
  cover.add(label);

  // The cloth that wraps the spine: one curved strip from board to board.
  const CURVE = 16;
  const spineShape = new BufferGeometry();
  spineShape.setAttribute("position", movingAttribute(2 * (CURVE + 1), 3));
  spineShape.setAttribute("normal", movingAttribute(2 * (CURVE + 1), 3));
  const spineUv = attribute(2 * (CURVE + 1), 2);
  for (let i = 0; i <= CURVE; i += 1) {
    spineUv.setXY(i, i / CURVE, 0);
    spineUv.setXY(CURVE + 1 + i, i / CURVE, 1);
  }
  spineShape.setAttribute("uv", spineUv);
  spineShape.setIndex(gridIndex(1, CURVE));
  solid(spineShape, cloth);
  const giltMesh = new Mesh(spineShape, gilt);
  giltMesh.frustumCulled = false;
  gilt.polygonOffset = true;
  gilt.polygonOffsetFactor = -2;
  gilt.polygonOffsetUnits = -2;
  body.add(giltMesh);
  const bendSpine = (hinge) => {
    const [dx, dz] = [Math.cos(hinge.angle), Math.sin(hinge.angle)];
    const reach = 0.2;
    const from = [HINGE, -THICK - BOARD];
    const a = [from[0] - reach, from[1]];
    const to = [hinge.x + dx * HINGE - dz * BOARD, hinge.z + dz * HINGE + dx * BOARD];
    const b = [to[0] - dx * reach, to[1] - dz * reach];
    const { position, normal } = spineShape.attributes;
    for (let i = 0; i <= CURVE; i += 1) {
      const t = i / CURVE;
      const s = 1 - t;
      const [k0, k1, k2, k3] = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
      const [d0, d1, d2] = [3 * s * s, 6 * s * t, 3 * t * t];
      const x = k0 * from[0] + k1 * a[0] + k2 * b[0] + k3 * to[0];
      const z = k0 * from[1] + k1 * a[1] + k2 * b[1] + k3 * to[1];
      const tx = d0 * (a[0] - from[0]) + d1 * (b[0] - a[0]) + d2 * (to[0] - b[0]);
      const tz = d0 * (a[1] - from[1]) + d1 * (b[1] - a[1]) + d2 * (to[1] - b[1]);
      const length = Math.hypot(tx, tz) || 1;
      [0, 1].forEach((r) => {
        position.setXYZ(r * (CURVE + 1) + i, x, (r - 0.5) * BOARD_H, z);
        normal.setXYZ(r * (CURVE + 1) + i, -tz / length, 0, tx / length);
      });
    }
    position.needsUpdate = true;
    normal.needsUpdate = true;
  };

  // The packed pages on each side: only their three outer edges are ever seen.
  const createStack = () => {
    const side = COLS + 1;
    const count = 4 * side + 4;
    const shape = new BufferGeometry();
    shape.setAttribute("position", movingAttribute(count, 3));
    shape.setAttribute("normal", movingAttribute(count, 3));
    const uv = attribute(count, 2);
    for (let c = 0; c < side; c += 1) {
      [0, 1, 2, 3].forEach((strip) => uv.setXY(strip * side + c, c / COLS, strip % 2));
    }
    [0, 1, 2, 3].forEach((k) => uv.setXY(4 * side + k, k > 1 ? 1 : 0, k % 2));
    shape.setAttribute("uv", uv);
    const f = 4 * side;
    shape.setIndex([...gridIndex(1, COLS), ...gridIndex(1, COLS, 2 * side), f, f + 1, f + 3, f, f + 3, f + 2]);
    solid(shape, edgeMaterial);
    return (upper, lower) => {
      const { position, normal } = shape.attributes;
      const [tx, tz] = [upper[2 * COLS] - upper[2 * COLS - 2], upper[2 * COLS + 1] - upper[2 * COLS - 1]];
      const [dx, dz] = [upper[2 * COLS] - lower[2 * COLS], upper[2 * COLS + 1] - lower[2 * COLS + 1]];
      const length = Math.hypot(dx, dz) || 1;
      // Normals follow the winding, so whichever side of the paper is seen is lit correctly.
      const facing = Math.sign(tx * dz - tz * dx) || 1;
      for (let c = 0; c < side; c += 1) {
        [[upper, 1], [lower, 1], [upper, -1], [lower, -1]].forEach(([profile, y], strip) => {
          position.setXYZ(strip * side + c, profile[2 * c], (y * PAGE_H) / 2, profile[2 * c + 1]);
          normal.setXYZ(strip * side + c, 0, facing, 0);
        });
      }
      [[upper, 1], [lower, 1], [upper, -1], [lower, -1]].forEach(([profile, y], k) => {
        position.setXYZ(f + k, profile[2 * COLS], (y * PAGE_H) / 2, profile[2 * COLS + 1]);
        normal.setXYZ(f + k, -dz / length, 0, dx / length);
      });
      position.needsUpdate = true;
      normal.needsUpdate = true;
    };
  };
  const rightStack = createStack();
  const leftStack = createStack();

  const leafIndex = gridIndex(ROWS, COLS);
  const leaves = Array.from({ length: LEAVES }, (_, i) => {
    const position = movingAttribute(POINTS, 3);
    const normal = movingAttribute(POINTS, 3);
    const [right = "blank", left = "blank"] = PRINTED[i] || [];
    const sides = ["right", "left"].map((side) => {
      const shape = new BufferGeometry();
      shape.setAttribute("position", position);
      shape.setAttribute("normal", normal);
      const uv = attribute(POINTS, 2);
      for (let p = 0; p < POINTS; p += 1) {
        const across = ((p % (COLS + 1)) / COLS) ** 1.5;
        uv.setXY(p, side === "right" ? across : 1 - across, Math.floor(p / (COLS + 1)) / ROWS);
      }
      shape.setAttribute("uv", uv);
      shape.setIndex(leafIndex);
      const mesh = solid(shape, paper(side === "right" ? right : left, side));
      mesh.castShadow = side === "right"; // one side is enough
      return mesh;
    });
    return { position, normal, sides };
  });

  /* ---- light ---- */
  scene.add(new HemisphereLight(0xf8f9ff, 0xc3cef0, 2.05));
  const key = new DirectionalLight(0xfff6e8, 1.5);
  key.castShadow = true;
  key.shadow.mapSize.set(512, 512);
  key.shadow.radius = 4;
  key.shadow.blurSamples = 8;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.012;
  scene.add(key, key.target);

  // The cloth under the book is the page's own background. This only draws the shadow and the folds on it.
  const waves = createWaves(TABLE_W, TABLE_H);
  const tableShape = new PlaneGeometry(TABLE_W, TABLE_H, waves.cols - 1, waves.rows - 1);
  const folds = movingAttribute(waves.cols * waves.rows, 2);
  tableShape.setAttribute("fold", folds);
  const tableMaterial = new ShadowMaterial({ color: 0x050c24, opacity: 0.42 });
  tableMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute vec2 fold;\nvarying float vLit;\n${shader.vertexShader}`
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n\ttransformed.z += fold.x;\n\tvLit = fold.y;");
    shader.fragmentShader = `varying float vLit;\n${shader.fragmentShader}`
      .replace("gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );", `
        float shade = opacity * ( 1.0 - getShadowMask() );
        float lit = abs( vLit ) * ( 1.0 - shade );
        vec3 tint = vLit > 0.0 ? vec3( 0.3, 0.5, 1.0 ) : color; // lit cloth is a brighter blue, not white
        gl_FragColor = vec4( ( tint * lit + color * shade ) / max( lit + shade, 0.0001 ), lit + shade );`);
  };
  const table = new Mesh(tableShape, tableMaterial);
  table.receiveShadow = true;
  table.frustumCulled = false;
  scene.add(table);

  /* ---- movement ---- */
  const page = createSpring(0, 4.4);
  const ajar = createSpring(0, 7, 0.25);
  const tiltX = createSpring(0, 5, 0.3);
  const tiltY = createSpring(0, 5, 0.3);
  const place = {
    x: createSpring(0, 5, 0.12), y: createSpring(0, 5, 0.12), w: createSpring(1, 5), h: createSpring(1, 5),
    solo: createSpring(0, 5), // 1 on a phone: one page fills the slot, and the other runs off the screen
  };
  const springs = [page, ajar, tiltX, tiltY, ...Object.values(place)];
  let drift = drifted || still ? 1 : FIRST_MOMENT;
  let hovered = false;
  let ajarTo = 0;
  let slot = null;
  let placed = false;
  let shapeKey = "";

  const measure = () => {
    if (!slot || !slot.isConnected || !host.clientHeight) return;
    const box = slot.getBoundingClientRect();
    const view = host.getBoundingClientRect();
    const unit = VIEW_H / view.height;
    place.x.to = (box.left + box.width / 2 - view.left - view.width / 2) * unit;
    place.y.to = -(box.top + box.height / 2 - view.top - view.height / 2) * unit;
    place.w.to = Math.max(box.width * unit, 0.1);
    place.h.to = Math.max(box.height * unit, 0.1);
    // One page alone, but only where that makes it clearly bigger than in the whole spread.
    place.solo.to = box.width < SOLO_WIDTH && box.width / 4.9 < 0.8 * (box.height / 3.3) ? 1 : 0;
    if (!placed) Object.values(place).forEach((s) => { s.x = s.to; });
    placed = true;
  };

  /** Writes a new word in ink, or takes an old one back first. */
  const pen = (dt, ready) => {
    let changed = false;
    Object.values(lines).forEach((line) => {
      if (line.text !== line.to) {
        line.ink = Math.max(0, line.ink - dt * 5);
        if (line.ink === 0) line.text = line.to;
        changed = true;
      } else if (line.text && line.ink < 1 && ready) {
        line.ink = still ? 1 : Math.min(1, line.ink + dt / (0.3 + 0.075 * line.text.length));
        changed = true;
      }
    });
    if (changed) {
      paintLabel(labelCanvas, lines);
      labelTexture.needsUpdate = true;
    }
    return changed;
  };

  const profiles = [0, 1, 2, 3].map(() => new Float32Array(2 * (COLS + 1)));
  /** Pushes the cloth under a point of the book. */
  const brush = (x, y, force, radius) => {
    waves.push(book.position.x + (body.position.x + x) * book.scale.x, book.position.y + y * book.scale.x, force, radius);
  };

  const shapeBook = (open, turns, dt) => {
    const hinge = coverHinge(open);
    cover.position.set(hinge.x, 0, hinge.z);
    cover.rotation.y = -hinge.angle;
    bendSpine(hinge);

    const turned = [open, ...turns.slice(1)];
    // The first leaf belongs to the cover and the last one never moves. The others drift in, lowest first.
    const landing = (i) => (
      drift < 1 && i > 0 && i < LEAVES - 1 ? smooth(clamp((drift * DRIFT_S - (LEAVES - 2 - i) * 0.11) / 1.3)) : 1
    );
    const top = topLeaves(turned, (i) => landing(i) === 1);
    leaves.forEach(({ position, normal, sides }, i) => {
      const progress = landing(i);
      const turn = turned[i];
      const seen = progress < 1 || (open > 0 && ((turn > 0 && turn < 1) || i === top.left || i === top.right));
      sides.forEach((mesh) => { mesh.visible = seen; });
      if (!seen) return;
      leafGrid(position.array, { u: leafPlace(i), turn, open, withCover: i === 0 });
      if (progress < 1) {
        driftLeaf(position.array, i, progress);
        const middle = 3 * ((ROWS / 2) * (COLS + 1) + COLS / 2);
        brush(position.array[middle], position.array[middle + 1], -SHEET_WIND * dt * (1 - progress), 0.5);
      }
      leafNormals(normal.array, position.array);
      position.needsUpdate = true;
      normal.needsUpdate = true;
    });

    const [a, b, c, d] = profiles;
    rightStack(
      leafProfile(a, { u: leafPlace(top.right), turn: 0, open }),
      leafProfile(b, { u: 1, turn: 0, open }),
    );
    leftStack(
      leafProfile(c, { u: leafPlace(top.left), turn: open, open, withCover: true }),
      leafProfile(d, { u: 0, turn: open, open, withCover: true }),
    );
  };

  // Where each leaf was one frame ago: as it lands, the air it pushes out moves the cloth.
  let before = new Array(LEAVES).fill(0);
  const blow = (turns) => {
    turns.forEach((turn, i) => {
      const side = before[i] < 0.88 && turn >= 0.88 ? -1 : before[i] > 0.12 && turn <= 0.12 ? 1 : 0;
      if (!side) return;
      const force = i === 0 ? -0.5 : -0.24;
      [-0.5, -0.25, 0, 0.25, 0.5].forEach((k) => {
        brush(side * 1.06 * PAGE_W, k * PAGE_H, force, 0.34);
        brush(side * (0.5 + k) * PAGE_W, -0.54 * PAGE_H, force, 0.34);
      });
    });
    before = turns;
  };

  const update = (dt) => {
    let moving = false;
    if (still) {
      drift = 1;
      springs.forEach((s) => { s.x = s.to; s.v = 0; });
    } else {
      if (drift < 1) {
        // someone who scrolls straight on should not wait for the opening
        drift = Math.min(1, drift + dt / (page.to > 0.5 ? 0.9 : DRIFT_S));
        moving = true;
      }
      ajar.to = hovered ? 1 : ajarTo;
      springs.forEach((s) => { if (advance(s, dt)) moving = true; });
    }

    const at = clamp(page.x / LAST_PAGE) * LAST_PAGE;
    const { open: told, turns } = bookAt(at);
    const waiting = 0.6 * (1 - smooth(clamp((drift - 0.7) / 0.3)));
    const open = Math.max(told, waiting, AJAR * clamp(ajar.x));

    const lifted = clamp(ajar.x) * (1 - told);

    // A wide slot shows the whole spread. On a phone, one page fills it. A lifted cover comes closer and looks
    // bigger, so the book steps back a little to stay in its slot.
    const size = (1 - 0.09 * Math.max(lifted, waiting)) * Math.min(
      place.w.x / mix(2.5, mix(4.9, 2.45, place.solo.x), told),
      place.h.x / mix(3.55, 3.3, told),
    );
    book.scale.setScalar(size);
    book.position.set(place.x.x, place.y.x + 0.2 * told * size, 0); // lying back, it looks lower than it is
    body.position.x = mix(-PAGE_W / 2, mix(THICK / 2, -PAGE_W / 2, place.solo.x), told);
    const from = Math.min(LAST_PAGE - 1, Math.floor(at));
    const pose = POSES[from].map((v, k) => mix(mix(v, POSES[from + 1][k], smooth(at - from)), AJAR_POSE[k], lifted));
    book.rotation.set(pose[0] + tiltX.x, pose[1] + tiltY.x, pose[2]);

    const nextKey = `${at.toFixed(4)} ${open.toFixed(4)} ${drift.toFixed(4)}`;
    if (nextKey !== shapeKey) {
      shapeKey = nextKey;
      shapeBook(open, turns, dt);
      moving = true;
    }
    blow([open, ...turns.slice(1)]);
    // a book on its way to another page drags the cloth along
    if (Math.abs(place.x.v) > 0.4) waves.push(book.position.x, book.position.y, -0.6 * Math.abs(place.x.v) * dt, 0.9);

    if (moving || dt === 0) {
      table.position.z = -0.85 * size;
      table.scale.x = Math.max(1, (VIEW_H * camera.aspect * 1.12) / TABLE_W);
      key.target.position.copy(book.position);
      key.position.set(book.position.x - 2.7 * size, book.position.y + 3.5 * size, 6.2 * size);
      const reach = mix(8, 3.6, smooth(drift)) * size; // the loose sheets throw their shadows far out
      Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: 14 * size });
      key.shadow.camera.updateProjectionMatrix();
      renderer.shadowMap.needsUpdate = true;
    }

    // From here on, the shadow on the book stays as it is.
    if (pen(dt, open < 0.04)) moving = true;
    if (waves.step(dt)) {
      waves.fold(folds.array);
      folds.needsUpdate = true;
      moving = true;
    }
    return moving;
  };

  /* ---- the frame loop ---- */
  let raf = 0;
  let last = 0;
  let visible = true;
  let ready = false;
  let gone = false;
  // Pixels drawn per CSS pixel: now, at rest, and the most this graphics chip keeps up with.
  let ratio = 1;
  let best = 1;
  let brisk = Infinity;
  let slowFrames = 0;

  // Changing the size of the canvas makes the page wait for the chip, so it is done only when it must be.
  let sized = "";
  const resize = () => {
    const [w, h] = [host.clientWidth, host.clientHeight];
    const next = `${w} ${h} ${ratio}`;
    if (!w || !h || next === sized) return;
    sized = next;
    renderer.setDrawingBufferSize(w, h, ratio);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    measure();
    if (!ready) return;
    update(0);
    renderer.render(scene, camera); // a new size clears the canvas, so draw before the browser paints
  };
  const setRatio = (next) => {
    ratio = next;
    resize();
  };
  const fit = () => {
    const area = host.clientWidth * host.clientHeight || 1;
    best = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / area));
    setRatio(Math.min(best, brisk));
  };

  const frame = (now) => {
    raf = 0;
    if (now - last < SHORTEST_FRAME) {
      raf = requestAnimationFrame(frame);
      return;
    }
    const passed = (now - last) / 1000;
    last = now;
    const moving = update(Math.min(passed, 0.1));
    renderer.render(scene, camera);
    if (!moving || !visible) {
      setRatio(best);
      return;
    }
    // Where frames come too slowly, draw fewer pixels until everything rests again.
    slowFrames = passed > 1 / 45 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
    if (slowFrames > 10 && ratio > LOWEST_RATIO) {
      slowFrames = 0;
      brisk = Math.max(LOWEST_RATIO, ratio * 0.8);
      setRatio(brisk);
    }
    raf = requestAnimationFrame(frame);
  };
  const wake = () => {
    if (raf || gone || !ready || !visible) return;
    const now = performance.now();
    if (now - last > 5000) brisk *= 1.25; // the chip may only have been busy last time, so try a little more
    last = now;
    slowFrames = 0;
    setRatio(Math.min(best, brisk));
    raf = requestAnimationFrame(frame);
  };

  // The book leans towards the pointer and opens a little under it. The pointer also brushes over the cloth.
  let hand = null;
  const onPointer = (e) => {
    if (e.pointerType === "touch" || still) return;
    const view = host.getBoundingClientRect();
    const across = (e.clientX - view.left) / view.width - 0.5;
    const up = 0.5 - (e.clientY - view.top) / view.height;
    tiltY.to = 0.42 * across;
    tiltX.to = -0.24 * up;
    const size = book.scale.x;
    const [x, y] = [across * VIEW_H * camera.aspect, up * VIEW_H];
    hovered = Math.abs(x - book.position.x) < 1.2 * size && Math.abs(y - book.position.y) < 1.55 * size;

    const far = 1 - table.position.z / camera.position.z; // the cloth lies behind the book
    const to = { x: (x * far) / table.scale.x, y: y * far };
    const length = hand ? Math.hypot(to.x - hand.x, to.y - hand.y) : 0;
    const dabs = Math.min(12, Math.ceil(length / 0.2));
    for (let n = 1; n <= dabs; n += 1) {
      waves.push(mix(hand.x, to.x, n / dabs), mix(hand.y, to.y, n / dabs), -HAND * Math.min(length / dabs, 0.2), 0.32);
    }
    hand = to;
    wake();
  };
  const onLeave = () => {
    hovered = false;
    hand = null;
    tiltX.to = 0;
    tiltY.to = 0;
    wake();
  };
  const onRestored = () => { renderer.shadowMap.needsUpdate = true; wake(); };
  const sizeWatch = new ResizeObserver(() => { fit(); measure(); wake(); }); // of the canvas and of the slot
  const viewWatch = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); });

  const setDark = (isDark) => {
    renderer.toneMappingExposure = isDark ? 0.9 : 1.14;
    wake();
  };
  setDark(dark);
  const setStill = (isStill) => {
    still = isStill;
    if (still) onLeave();
    wake();
  };

  /** What the page wants: { slot, page, ajar, project, name }. */
  const show = (next) => {
    if (next.slot !== slot) {
      if (slot) sizeWatch.unobserve(slot);
      slot = next.slot;
      if (slot) sizeWatch.observe(slot);
      measure();
    }
    page.to = next.page || 0;
    ajarTo = next.ajar || 0;
    lines.project.to = next.project || "";
    lines.name.to = next.name || "";
    wake();
  };

  // Prepare everything first, a little in each frame, so neither the page nor the opening stutters. Nothing
  // may draw before this is done: the browser would then stop and compile the shaders on the spot.
  fit();
  show(wanted);
  await renderer.compileAsync(scene, camera);
  for (const texture of textures) {
    await nextFrame();
    renderer.initTexture(texture);
  }
  await chipDone(renderer.getContext());
  update(0);
  renderer.render(scene, camera); // the first moment of the opening; drawing it also prepares the shadows
  host.dataset.ready = "true";
  await chipDone(renderer.getContext());
  ready = true;
  drifted = true;

  window.addEventListener("pointermove", onPointer, { passive: true });
  document.documentElement.addEventListener("pointerleave", onLeave);
  renderer.domElement.addEventListener("webglcontextrestored", onRestored);
  sizeWatch.observe(host);
  viewWatch.observe(host);

  return {
    setDark,
    setStill,
    show,
    dispose: () => {
      gone = true;
      cancelAnimationFrame(raf);
      sizeWatch.disconnect();
      viewWatch.disconnect();
      window.removeEventListener("pointermove", onPointer);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      renderer.domElement.removeEventListener("webglcontextrestored", onRestored);
      scene.traverse((item) => {
        if (item.geometry) item.geometry.dispose();
        if (item.material) item.material.dispose();
      });
      textures.forEach((texture) => texture.dispose());
      key.dispose();
      renderer.dispose();
      renderer.forceContextLoss(); // browsers allow only a few contexts at once
      renderer.domElement.remove();
      delete host.dataset.ready;
    },
  };
};
