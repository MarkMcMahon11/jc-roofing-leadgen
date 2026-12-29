// The 3D model and the timelapse, drawn with three.js. Loaded only in the browser, only when someone opens the 3D view.
// A simple model of a home like theirs (not a survey): walls, windows, the old roof, then each layer of the new one.
// For a solar quote: their roof as it is, then brackets, rails and panels on the side that gets the most sun.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CHIMNEY, EAVES, PANEL, VERGE, chimneyX, panelLayout, pitchDeg, progressOf, roofHex, sizeOf, stageAt, stagesFor, totalTime, wallHex, type HouseSpec, type Stage } from "@/lib/roof3d";

type Slope = {
  o: THREE.Vector3; u: THREE.Vector3; s: THREE.Vector3; n: THREE.Vector3; // origin on the eaves line, along-eaves, up-slope, outward
  L: number; range: (s: number) => [number, number]; // usable u at slope distance s
};
type Piece = { m: THREE.Matrix4; pos: THREE.Vector3; q: THREE.Quaternion; n: THREE.Vector3; at: number; course: number; slope: number; idx: number };

export type RoofScene = {
  stages: Stage[]; total: number;
  play(from?: number): void; pause(): void; seek(t: number): void; playing(): boolean;
  onTick(cb: (t: number, stage: Stage) => void): void;
  record(opts: { brand: string; caption: (t: number) => string }): Promise<Blob | null>;
  dispose(): void;
};

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const mix = (a: string, b: string, k: number) => new THREE.Color(a).lerp(new THREE.Color(b), k);
// Small, repeatable randomness, so the same house looks the same every time
const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** `panels`: a solar quote, with this many panels (the roof stays as it is); otherwise a new roof. */
export function createRoofScene(host: HTMLElement, spec: HouseSpec, opts: { reduced?: boolean; panels?: number } = {}): RoofScene {
  const solar = opts.panels !== undefined;
  const sunSide = solar && spec.sun === "back" ? 1 : 0; // the slope the panels go on: 0 front, 1 back
  const stages = stagesFor(spec.kind, spec.chimney, solar ? "solar" : "roof");
  const total = totalTime(stages);
  const st = (id: string) => stages.find((x) => x.id === id);

  // ---------------- size of the home ----------------
  const { length: W, depth: D } = sizeOf(spec); // our home: along the ridge, and front to back (their measurements if they gave them)
  const H = spec.storeys * 2.65 + 0.25; // eaves height
  const pitch = THREE.MathUtils.degToRad(pitchDeg(spec));
  const e = EAVES; // eaves overhang
  const v = VERGE; // verge overhang on a pointed end
  const half = D / 2 + e;
  const L = half / Math.cos(pitch);
  const R = (D / 2) * Math.tan(pitch);
  const eaveY = H - e * Math.tan(pitch);
  // The block: next-door houses share the roof (semi: one on the right; terrace: one each side)
  const nextL = spec.form === "terrace" ? W : 0;
  const nextR = spec.form === "terrace" || spec.form === "semi" ? W : 0;
  const X0 = -nextL - W / 2, X1 = W / 2 + nextR; // whole block
  const LO = nextL ? -W / 2 : -Infinity, HI = nextR ? W / 2 : Infinity;
  const ours = (x: number) => x >= LO && x <= HI;
  const hipL = spec.roof === "hip", hipR = spec.roof === "hip";
  const ridgeA = hipL ? X0 + D / 2 : X0 - v, ridgeB = hipR ? X1 - D / 2 : X1 + v;

  // ---------------- renderer, scene, camera ----------------
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.localClippingEnabled = true; // slates are cut to the hips and verges
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const canvas = renderer.domElement;
  canvas.style.display = "block";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.touchAction = "pan-y";
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#cfe2f1");
  scene.fog = new THREE.Fog("#cfe2f1", 38, 90);
  const camera = new THREE.PerspectiveCamera(34, 4 / 3, 0.1, 200);
  const target = new THREE.Vector3(0, (H + R) * 0.52, 0);
  const radius = Math.max(W + nextL * 0.35 + nextR * 0.35, D) * 1.75 + H * 0.9 + 4;

  scene.add(new THREE.HemisphereLight("#eaf4ff", "#6d7d55", 1.25));
  const sun = new THREE.DirectionalLight("#fff4e0", 2.4);
  sun.position.set(-14, 22, sunSide ? -16 : 16); // the sun on the side with the panels
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 70 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);

  const disposables: { dispose(): void }[] = [];
  const mat = (color: THREE.ColorRepresentation, o: THREE.MeshStandardMaterialParameters = {}) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...o });
    disposables.push(m);
    return m;
  };
  const geo = <G extends THREE.BufferGeometry>(g: G) => { disposables.push(g); return g; };
  const add = (g: THREE.BufferGeometry, m: THREE.Material, p: [number, number, number], parent: THREE.Object3D = scene, shadow = true) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(...p);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // ground, a path to the door, and a low wall along the front garden
  const ground = add(geo(new THREE.CircleGeometry(80, 48)), mat("#7f9b5b", { roughness: 1 }), [0, 0, 0], scene, false);
  ground.rotation.x = -Math.PI / 2;
  add(geo(new THREE.BoxGeometry(1.3, 0.04, 5)), mat("#b9b3a6"), [W * 0.18, 0.02, D / 2 + 2.6], scene, false);
  add(geo(new THREE.BoxGeometry(X1 - X0 + 2, 0.6, 0.3)), mat("#9b9488"), [(X0 + X1) / 2, 0.3, D / 2 + 5.2]);

  // ---------------- walls, windows and doors ----------------
  const wallCol = wallHex(spec.wall);
  const wallMat = mat(wallCol, { roughness: 0.95 });
  const nextWall = mat(mix(wallCol, "#b9bcc0", 0.45), { roughness: 0.95 });
  const glass = mat("#2a3440", { roughness: 0.25, metalness: 0.1 });
  const frame = mat("#f4f4f1", { roughness: 0.6 });
  const door = mat(spec.wall === "white" || spec.wall === "cream" ? "#1f3b5a" : "#f2efe8");
  const house = (cx: number, w: number, m: THREE.Material) => {
    add(geo(new THREE.BoxGeometry(w, H, D)), m, [cx, H / 2, 0]);
    const per = Math.max(1, Math.round(w / 2.8));
    for (let f = 0; f < spec.storeys; f++) {
      for (let i = 0; i < per; i++) {
        const x = cx - w / 2 + (w / per) * (i + 0.5);
        const ground = f === 0;
        const isDoor = ground && i === (per > 1 ? 1 : 0) && per > 0;
        for (const side of [1, -1]) {
          if (isDoor && side === 1) {
            add(geo(new THREE.BoxGeometry(1.1, 2.15, 0.1)), frame, [x, 1.12, (D / 2) * side]);
            add(geo(new THREE.BoxGeometry(0.95, 2.05, 0.14)), door, [x, 1.07, (D / 2) * side]);
            continue;
          }
          const y = 0.25 + f * 2.65 + 1.45;
          add(geo(new THREE.BoxGeometry(1.25, 1.35, 0.1)), frame, [x, y, (D / 2) * side], scene, false);
          add(geo(new THREE.BoxGeometry(1.05, 1.15, 0.14)), glass, [x, y, (D / 2) * side], scene, false);
          add(geo(new THREE.BoxGeometry(1.35, 0.08, 0.22)), frame, [x, y - 0.72, (D / 2 + 0.05) * side], scene, false);
        }
      }
    }
  };
  house(0, W, wallMat);
  if (nextR) house(W / 2 + nextR / 2, nextR, nextWall);
  if (nextL) house(-W / 2 - nextL / 2, nextL, nextWall);
  // pointed ends: the triangle of wall up to the ridge
  const gableEnd = (x: number, m: THREE.Material) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([x, H, -D / 2, x, H, D / 2, x, H + R, 0], 3));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(geo(g), m);
    (m as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    mesh.castShadow = true;
    scene.add(mesh);
  };
  if (!hipL) gableEnd(X0, nextL ? nextWall : wallMat);
  if (!hipR) gableEnd(X1, nextR ? nextWall : wallMat);
  // the loft, dark, seen between the rafters while the roof is open
  const loftMat = mat("#1c1a17", { roughness: 1, side: THREE.DoubleSide });

  // ---------------- the roof's slopes ----------------
  const c = Math.cos(pitch), s = Math.sin(pitch);
  const slopes: Slope[] = [];
  const along = (sd: number, left: boolean, hip: boolean, end: number) => (hip ? (left ? end - e + (sd / L) * half : end + e - (sd / L) * half) : left ? end - v : end + v);
  slopes.push({ o: new THREE.Vector3(0, eaveY, half), u: new THREE.Vector3(1, 0, 0), s: new THREE.Vector3(0, s, -c), n: new THREE.Vector3(0, c, s), L,
    range: (sd) => [along(sd, true, hipL, X0), along(sd, false, hipR, X1)] });
  slopes.push({ o: new THREE.Vector3(0, eaveY, -half), u: new THREE.Vector3(1, 0, 0), s: new THREE.Vector3(0, s, c), n: new THREE.Vector3(0, c, -s), L,
    range: (sd) => [along(sd, true, hipL, X0), along(sd, false, hipR, X1)] });
  if (hipL) slopes.push({ o: new THREE.Vector3(X0 - e, eaveY, 0), u: new THREE.Vector3(0, 0, 1), s: new THREE.Vector3(c, s, 0), n: new THREE.Vector3(-s, c, 0), L,
    range: (sd) => [-half * (1 - sd / L), half * (1 - sd / L)] });
  if (hipR) slopes.push({ o: new THREE.Vector3(X1 + e, eaveY, 0), u: new THREE.Vector3(0, 0, 1), s: new THREE.Vector3(-c, s, 0), n: new THREE.Vector3(s, c, 0), L,
    range: (sd) => [-half * (1 - sd / L), half * (1 - sd / L)] });
  const at = (sl: Slope, u: number, sd: number, out = 0) => sl.o.clone().addScaledVector(sl.u, u).addScaledVector(sl.s, sd).addScaledVector(sl.n, out);
  const frameOf = (sl: Slope) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(sl.u, sl.n, sl.u.clone().cross(sl.n)));
  const isOurs = (p: THREE.Vector3) => ours(p.x);
  // A flat piece of a slope, between slope distances a and b, clipped to the slope's edges
  const band = (sl: Slope, a: number, b: number, out: number, clip?: (x: number) => boolean) => {
    const [a0, a1] = sl.range(a), [b0, b1] = sl.range(b);
    let p = [at(sl, a0, a, out), at(sl, a1, a, out), at(sl, b1, b, out), at(sl, b0, b, out)];
    if (clip && sl.u.x === 1) { // only our part of a long slope
      const cl = (x: number) => Math.min(HI, Math.max(LO, x));
      if (cl(a1) - cl(a0) < 0.05 && cl(b1) - cl(b0) < 0.05) return null;
      p = [at(sl, cl(a0), a, out), at(sl, cl(a1), a, out), at(sl, cl(b1), b, out), at(sl, cl(b0), b, out)];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p.flatMap((q) => [q.x, q.y, q.z]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.computeVertexNormals();
    return geo(g);
  };
  // which slopes (or which part) are ours: a hip end belongs to whoever owns that end of the block
  const slopeOurs = (i: number) => i < 2 ? true : (i === 2 ? !nextL : !nextR);

  // the chimney: on the ridge, near our left end (a semi's chimney usually sits on the shared wall)
  const chX = chimneyX(spec, { length: W, depth: D });
  const chW = CHIMNEY.w, chD = CHIMNEY.d;
  const inChimney = (p: THREE.Vector3, pad = 0.15) => spec.chimney && Math.abs(p.x - chX) < chW / 2 + pad && Math.abs(p.z) < chD / 2 + pad;

  // ---------------- under the slates: loft, rafters or sarking, membrane, battens ----------------
  const under = new THREE.Group();
  scene.add(under);
  slopes.forEach((sl, i) => {
    if (!slopeOurs(i)) return;
    const loft = band(sl, 0.25, L - 0.02, -0.25, () => false);
    if (loft) under.add(new THREE.Mesh(loft, loftMat));
  });
  const raftMat = mat("#b98a55");
  const sarkMat = mat("#c79b63", { roughness: 0.9 });
  const freshMat = mat("#e8c48a", { roughness: 0.8, transparent: true, opacity: 0 });
  const fresh: THREE.Mesh[] = [];
  // how far up the slope a rafter at u runs (on a hip roof, the ones near the corners are shorter)
  const rafterLen = (sl: Slope, u: number) => { let top = L; while (top > 0.2 && (u < sl.range(top)[0] || u > sl.range(top)[1])) top -= 0.1; return top; };
  slopes.forEach((sl, i) => {
    if (!slopeOurs(i)) return;
    const q = frameOf(sl);
    // rafters every 0.6 m
    const [u0, u1] = sl.range(0);
    for (let u = u0 + 0.3; u < u1; u += 0.6) {
      if (sl.u.x === 1 && !ours(u)) continue;
      const top = rafterLen(sl, u);
      if (top < 0.3) continue;
      const g = geo(new THREE.BoxGeometry(0.07, 0.14, top));
      const m = new THREE.Mesh(g, raftMat);
      m.quaternion.copy(q);
      m.position.copy(at(sl, u, top / 2, -0.07));
      m.castShadow = true;
      under.add(m);
    }
    // slates go on sarking boards: boards across the slope, a few of them renewed in "Timbers checked"
    if (spec.kind === "slate") {
      for (let k = 0, sd = 0; sd < L - 0.01; sd += 0.16, k++) {
        const b = band(sl, sd, Math.min(L, sd + 0.15), 0.012, () => false);
        if (!b) continue;
        const renewed = rnd(k * 7 + i * 31) > 0.86;
        const m = new THREE.Mesh(b, renewed ? freshMat : sarkMat);
        m.receiveShadow = true;
        under.add(m);
        if (renewed) fresh.push(m);
      }
    } else {
      // two rafters renewed
      for (let k = 0; k < 2; k++) {
        const u = THREE.MathUtils.lerp(-W / 2 + 0.6, W / 2 - 0.6, rnd(i * 13 + k * 3));
        if (sl.u.x !== 1) continue;
        const len = rafterLen(sl, u);
        if (len < 0.5) continue;
        const m = new THREE.Mesh(geo(new THREE.BoxGeometry(0.08, 0.15, len * 0.98)), freshMat);
        m.quaternion.copy(q);
        m.position.copy(at(sl, u, len / 2, -0.06));
        under.add(m);
        fresh.push(m);
      }
    }
  });
  // membrane: rolled on in bands from the gutter up
  const memMat = mat("#a9bdc9", { roughness: 0.6, transparent: true, opacity: 0.96, side: THREE.DoubleSide });
  const membrane: { m: THREE.Mesh; k: number; n: number }[] = [];
  slopes.forEach((sl, i) => {
    if (!slopeOurs(i)) return;
    const rows = Math.ceil(L / 1.0);
    for (let k = 0; k < rows; k++) {
      const b = band(sl, k * 1.0, Math.min(L, (k + 1) * 1.0 + 0.1), 0.035, () => false);
      if (!b) continue;
      const m = new THREE.Mesh(b, memMat);
      m.visible = false;
      m.receiveShadow = true;
      under.add(m);
      membrane.push({ m, k, n: rows });
    }
  });
  // battens (tiles only), one per row of tiles
  const gauge = spec.kind === "slate" ? 0.23 : 0.3;
  const battenMat = mat("#a6713e");
  const battens: { m: THREE.Mesh; k: number; n: number }[] = [];
  if (spec.kind === "tile") {
    slopes.forEach((sl, i) => {
      if (!slopeOurs(i)) return;
      const q = frameOf(sl);
      const rows = Math.floor((L - 0.1) / gauge);
      for (let k = 0; k < rows; k++) {
        const sd = 0.12 + k * gauge;
        let [u0, u1] = sl.range(sd);
        if (sl.u.x === 1) { u0 = Math.max(u0, LO); u1 = Math.min(u1, HI); }
        if (u1 - u0 < 0.2) continue;
        const m = new THREE.Mesh(geo(new THREE.BoxGeometry(u1 - u0, 0.035, 0.05)), battenMat);
        m.quaternion.copy(q);
        m.position.copy(at(sl, (u0 + u1) / 2, sd, 0.06));
        m.visible = false;
        m.castShadow = true;
        under.add(m);
        battens.push({ m, k, n: rows });
      }
    });
  }

  // ---------------- slates or tiles: the old roof, the new roof and next door's ----------------
  // Laid in courses right across each slope and past its edges, then cut along the hips and verges like a roofer cuts
  // them: each slope's pieces are clipped by the plane that halves the angle at a hip (so the two sides meet with no
  // gap under the hip tiles) or by the line of the verge on a pointed end.
  const pw = spec.kind === "slate" ? 0.42 : 0.34; // width of one slate or tile
  const lift = THREE.MathUtils.degToRad(spec.kind === "slate" ? 3.2 : 4.5);
  const cuts = slopes.map((sl, i) => {
    const planes: THREE.Plane[] = [];
    const inside = at(sl, (sl.range(L / 2)[0] + sl.range(L / 2)[1]) / 2, L / 2); // a point well inside the slope
    const keep = (pl: THREE.Plane) => { if (pl.distanceToPoint(inside) < 0) pl.negate(); planes.push(pl); };
    if (sl.u.x === 1) {
      // front or back: a hip end or a verge at each end
      for (const [hip, end, other] of [[hipL, X0 - v, 2], [hipR, X1 + v, hipL ? 3 : 2]] as const) {
        if (!hip) { keep(new THREE.Plane(new THREE.Vector3(1, 0, 0), -end)); continue; }
        const nh = slopes[other].n, corner = at(sl, sl.range(0)[end < 0 ? 0 : 1], 0);
        keep(new THREE.Plane().setFromNormalAndCoplanarPoint(sl.n.clone().sub(nh).normalize(), corner));
      }
    } else {
      // a hip end: the hips to the front and the back slopes
      for (const j of [0, 1]) {
        const corner = at(sl, sl.range(0)[j === 0 ? 1 : 0], 0);
        keep(new THREE.Plane().setFromNormalAndCoplanarPoint(sl.n.clone().sub(slopes[j].n).normalize(), corner));
      }
    }
    return { planes, i };
  });
  const pieces = { mine: [] as Piece[], next: [] as Piece[] };
  const perSlope = slopes.map(() => ({ mine: 0, next: 0 }));
  slopes.forEach((sl, si) => {
    const q = frameOf(sl).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -lift));
    const courses = Math.floor((L - 0.05) / gauge);
    for (let k = 0; k < courses; k++) {
      const sd = 0.02 + k * gauge + gauge;
      // the slope's width over the part of this course that shows
      const [a0, a1] = sl.range(Math.max(0, sd - gauge * 1.5)), [b0, b1] = sl.range(Math.min(L, sd + gauge * 0.6));
      const lo = Math.min(a0, b0), hi = Math.max(a1, b1);
      const off = (k % 2) * pw * 0.5;
      for (let u = Math.floor((lo - off) / pw) * pw + off + pw / 2 - pw; u <= hi + pw / 2; u += pw) {
        if (u + pw / 2 < lo || u - pw / 2 > hi) continue;
        const pos = at(sl, u, sd - gauge * 0.45, 0.1 + 0.006 * (k % 2));
        if (inChimney(pos)) continue;
        const mine = sl.u.x === 1 ? isOurs(pos) : slopeOurs(si);
        const piece: Piece = { m: new THREE.Matrix4(), pos, q, n: sl.n, at: 0, course: k / Math.max(1, courses - 1), slope: si, idx: perSlope[si][mine ? "mine" : "next"]++ };
        (mine ? pieces.mine : pieces.next).push(piece);
      }
    }
  });
  const pieceGeo = geo(new THREE.BoxGeometry(pw * 0.97, spec.kind === "slate" ? 0.018 : 0.045, gauge * 2.05));
  const newHex = roofHex(spec.colour, spec.kind);
  const oldHex = spec.kind === "slate" ? "#3f4448" : "#7a4a33";
  // one instanced mesh per slope (each slope has its own cuts), for the old roof, the new roof and next door's
  const make = (list: Piece[], tint: (p: Piece, i: number) => THREE.Color, rough: number) => slopes.map((_, si) => {
    const order = new Map(list.map((p, i) => [p, i]));
    const mine = list.filter((p) => p.slope === si);
    const m = new THREE.InstancedMesh(pieceGeo, mat("#ffffff", { roughness: rough, clippingPlanes: cuts[si].planes, clipShadows: true }), Math.max(1, mine.length));
    m.count = mine.length;
    m.castShadow = true;
    m.receiveShadow = true;
    mine.forEach((p) => { p.m.compose(p.pos, p.q, new THREE.Vector3(1, 1, 1)); m.setMatrixAt(p.idx, p.m); m.setColorAt(p.idx, tint(p, order.get(p)!)); });
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(m);
    return m;
  });
  const moss = new THREE.Color("#66733f");
  const oldMesh = make(pieces.mine, (p, i) => {
    const patch = Math.max(0, Math.sin(p.pos.x * 0.9 + 1.3) * Math.cos(p.pos.z * 1.7 - p.pos.y * 0.6)) * 0.8 * (1 - p.course);
    return new THREE.Color(oldHex).offsetHSL(0, -0.05, (rnd(i) - 0.5) * 0.08).lerp(moss, patch * 0.65);
  }, 0.95);
  const newMesh = make(pieces.mine, (_, i) => new THREE.Color(newHex).offsetHSL(0, 0, (rnd(i + 999) - 0.5) * 0.06), spec.kind === "slate" ? 0.55 : 0.7);
  if (pieces.next.length) make(pieces.next, (_, i) => new THREE.Color(spec.kind === "slate" ? "#575c61" : "#8a5038").offsetHSL(0, -0.03, (rnd(i + 55) - 0.5) * 0.07), 0.9);
  // a few old slates are already missing or slipped
  const gone = new Set(pieces.mine.map((_, i) => i).filter((i) => rnd(i * 3 + 7) > 0.975));
  // when each old piece comes off (top down), and each new one goes on (bottom up, left to right)
  const strip = st("strip"), cover = st("cover");
  pieces.mine.forEach((p, i) => { p.at = (1 - p.course) * 0.78 + rnd(i + 3) * 0.08; }); // all off by the end of the step
  const newAt = pieces.mine.map((p, i) => p.course * 0.8 + ((p.pos.x - X0) / (X1 - X0 + 1)) * 0.07 + rnd(i + 77) * 0.02); // all on by the end

  // ---------------- ridge, hips, chimney and lead ----------------
  const ridgeMat = mat(new THREE.Color(newHex).offsetHSL(0, 0, -0.04), { roughness: 0.6 });
  const oldRidgeMat = mat(new THREE.Color(oldHex).lerp(moss, 0.25), { roughness: 0.95 });
  const ridgeGeo = geo(new THREE.CylinderGeometry(0.17, 0.17, 0.44, 12, 1, false, 0, Math.PI));
  const ridgeTop = eaveY + L * s + 0.1;
  const ridgeRuns: { a: THREE.Vector3; b: THREE.Vector3; mine: (p: THREE.Vector3) => boolean }[] = [
    { a: new THREE.Vector3(ridgeA, ridgeTop, 0), b: new THREE.Vector3(ridgeB, ridgeTop, 0), mine: (p) => ours(p.x) },
  ];
  if (hipL) for (const z of [1, -1]) ridgeRuns.push({ a: new THREE.Vector3(X0 - e, eaveY + 0.1, z * half), b: new THREE.Vector3(ridgeA, ridgeTop, 0), mine: () => !nextL });
  if (hipR) for (const z of [1, -1]) ridgeRuns.push({ a: new THREE.Vector3(X1 + e, eaveY + 0.1, z * half), b: new THREE.Vector3(ridgeB, ridgeTop, 0), mine: () => !nextR });
  const ridgeNew: { m: THREE.Mesh; at: number }[] = [];
  const ridgeOld: THREE.Mesh[] = [];
  ridgeRuns.forEach((r, ri) => {
    const len = r.a.distanceTo(r.b);
    const n = Math.max(1, Math.round(len / 0.42));
    const dir = r.b.clone().sub(r.a).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    for (let k = 0; k < n; k++) {
      const p = r.a.clone().lerp(r.b, (k + 0.5) / n);
      if (inChimney(p, 0.05)) continue;
      const mine = r.mine(p);
      for (const which of mine ? ["old", "new"] : ["next"]) {
        const m = new THREE.Mesh(ridgeGeo, which === "new" ? ridgeMat : oldRidgeMat);
        m.position.copy(p);
        m.quaternion.copy(q);
        m.rotateY(-Math.PI / 2);
        m.castShadow = true;
        scene.add(m);
        if (which === "new") { m.visible = false; ridgeNew.push({ m, at: (ri ? 0.5 : 0) + (k / n) * 0.5 }); }
        if (which === "old") ridgeOld.push(m);
      }
    }
  });
  let lead: THREE.Mesh | null = null;
  if (spec.chimney) {
    const stack = mat(spec.wall === "red-brick" || spec.wall === "buff-brick" || spec.wall.includes("stone") ? new THREE.Color(wallCol).offsetHSL(0, 0, -0.05) : "#8b4a35", { roughness: 0.95 });
    const top = ridgeTop + 1.05;
    const base = eaveY + (L - chD / 2 / c) * s - 0.2;
    add(geo(new THREE.BoxGeometry(chW, top - base, chD)), stack, [chX, (top + base) / 2, 0]);
    add(geo(new THREE.BoxGeometry(chW + 0.12, 0.12, chD + 0.12)), stack, [chX, top, 0]);
    const pot = mat("#b3623d", { roughness: 0.8 });
    for (const dz of [-0.2, 0.2]) add(geo(new THREE.CylinderGeometry(0.1, 0.12, 0.45, 12)), pot, [chX, top + 0.28, dz]);
    lead = add(geo(new THREE.BoxGeometry(chW + 0.16, 0.5, chD + 0.16)), mat("#8e979e", { roughness: 0.45, metalness: 0.35 }), [chX, ridgeTop - 0.05, 0]);
    lead.visible = false;
  }

  // ---------------- scaffold round our home, built up the way it is on site ----------------
  // Each part has an order (0 = first up): base plates, then uprights and the tubes between them lift by lift,
  // boards at the working level, then guard rails, toe boards and a ladder. It comes down in reverse, top first.
  const scaff = new THREE.Group();
  scene.add(scaff);
  const tube = mat("#9aa3ab", { roughness: 0.4, metalness: 0.6 });
  const board = mat("#c8a15e", { roughness: 0.9 });
  const toeMat = mat("#d9b36d", { roughness: 0.9 });
  const plate = mat("#5f6a73", { roughness: 0.5, metalness: 0.4 });
  const deckY = Math.max(1.9, H - 0.55); // the working platform, just under the gutter
  const levels: number[] = [];
  for (let y = 2; y < deckY - 0.4; y += 2) levels.push(y);
  levels.push(deckY);
  const topY = deckY + 1.1;
  type Part = { m: THREE.Mesh; order: number; grow?: { y0: number; len: number }; tube?: boolean };
  const parts: Part[] = [];
  const Y = new THREE.Vector3(0, 1, 0);
  const tubeGeos = new Map<string, THREE.CylinderGeometry>();
  const tubeTo = (a: THREE.Vector3, b: THREE.Vector3, order: number, upright = false, r = 0.03) => {
    const len = a.distanceTo(b);
    const key = `${r}:${len.toFixed(2)}`;
    if (!tubeGeos.has(key)) tubeGeos.set(key, geo(new THREE.CylinderGeometry(r, r, len, 6)));
    const m = new THREE.Mesh(tubeGeos.get(key)!, tube);
    m.position.copy(a).lerp(b, 0.5);
    m.quaternion.setFromUnitVectors(Y, b.clone().sub(a).normalize());
    m.castShadow = true;
    scaff.add(m);
    parts.push({ m, order, grow: upright ? { y0: a.y, len } : undefined, tube: true });
  };
  const boxAt = (size: [number, number, number], p: THREE.Vector3, q: THREE.Quaternion, material: THREE.Material, order: number) => {
    const m = new THREE.Mesh(geo(new THREE.BoxGeometry(...size)), material);
    m.position.copy(p);
    m.quaternion.copy(q);
    m.castShadow = true;
    m.receiveShadow = true;
    scaff.add(m);
    parts.push({ m, order });
  };
  // runs along the inner line of standards; `out` points away from the wall
  const gap = 0.5, width = 1.0;
  const xa = nextL ? -W / 2 + 0.15 : -W / 2 - gap - width, xb = nextR ? W / 2 - 0.15 : W / 2 + gap + width;
  const runs: { a: THREE.Vector3; b: THREE.Vector3; out: THREE.Vector3 }[] = [
    { a: new THREE.Vector3(xa, 0, D / 2 + gap), b: new THREE.Vector3(xb, 0, D / 2 + gap), out: new THREE.Vector3(0, 0, 1) },
    { a: new THREE.Vector3(xa, 0, -D / 2 - gap), b: new THREE.Vector3(xb, 0, -D / 2 - gap), out: new THREE.Vector3(0, 0, -1) },
  ];
  if (!nextL) runs.push({ a: new THREE.Vector3(-W / 2 - gap, 0, -D / 2 - gap + 0.3), b: new THREE.Vector3(-W / 2 - gap, 0, D / 2 + gap - 0.3), out: new THREE.Vector3(-1, 0, 0) });
  if (!nextR) runs.push({ a: new THREE.Vector3(W / 2 + gap, 0, -D / 2 - gap + 0.3), b: new THREE.Vector3(W / 2 + gap, 0, D / 2 + gap - 0.3), out: new THREE.Vector3(1, 0, 0) });
  const nLev = levels.length;
  const liftOrder = (j: number) => 0.08 + (j / (nLev + 0.5)) * 0.68; // when lift j's uprights start
  runs.forEach((run, ri) => {
    const len = run.a.distanceTo(run.b);
    const dir = run.b.clone().sub(run.a).normalize();
    const n = Math.max(2, Math.round(len / 2.1) + 1);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(dir, Y, dir.clone().cross(Y)));
    const lines = [0, width].map((w) => ({ a: run.a.clone().addScaledVector(run.out, w), b: run.b.clone().addScaledVector(run.out, w) }));
    const stag = (k: number) => (k / n) * 0.05 + ri * 0.01;
    for (let k = 0; k < n; k++) {
      for (const [li, ln] of lines.entries()) {
        const p = ln.a.clone().lerp(ln.b, k / (n - 1));
        boxAt([0.45, 0.04, 0.22], p.clone().setY(0.02), q, board, 0.005 + stag(k)); // sole board
        boxAt([0.15, 0.015, 0.15], p.clone().setY(0.05), q, plate, 0.02 + stag(k)); // base plate
        let y0 = 0.05;
        [...levels, topY].forEach((y, j) => {
          tubeTo(p.clone().setY(y0), p.clone().setY(y), liftOrder(j) + stag(k) + li * 0.005, true, 0.032);
          y0 = y;
        });
      }
      // transoms: short tubes across, tying the two lines together at every lift
      levels.forEach((y, j) => {
        const p0 = lines[0].a.clone().lerp(lines[0].b, k / (n - 1)).addScaledVector(run.out, -0.25).setY(y);
        tubeTo(p0, p0.clone().addScaledVector(run.out, width + 0.4), liftOrder(j) + 0.09 + stag(k));
      });
    }
    // ledgers: long tubes along each line at every lift
    levels.forEach((y, j) => lines.forEach((ln) => tubeTo(ln.a.clone().setY(y), ln.b.clone().setY(y), liftOrder(j) + 0.07 + ri * 0.01)));
    // boards across the working level
    const mid = run.a.clone().lerp(run.b, 0.5).addScaledVector(run.out, width / 2);
    for (let bk = 0; bk < 4; bk++) {
      boxAt([len, 0.05, 0.22], mid.clone().addScaledVector(run.out, (bk - 1.5) * 0.24).setY(deckY + 0.06), q, board, 0.8 + bk * 0.015 + ri * 0.01);
    }
    // guard rails and toe board on the outside edge
    const o = lines[1];
    for (const h of [0.5, 1.0]) tubeTo(o.a.clone().setY(deckY + h), o.b.clone().setY(deckY + h), 0.89 + ri * 0.01);
    boxAt([len, 0.15, 0.03], o.a.clone().lerp(o.b, 0.5).setY(deckY + 0.13), q, toeMat, 0.91 + ri * 0.01);
    // a ladder up the front, near the right-hand end
    if (ri === 0) {
      const lx = o.a.clone().lerp(o.b, 0.82).addScaledVector(run.out, 0.35);
      for (const side of [-0.22, 0.22]) tubeTo(lx.clone().addScaledVector(dir, side).setY(0.02), lx.clone().addScaledVector(dir, side).setY(deckY + 1.0).addScaledVector(run.out, -0.25), 0.94, false, 0.025);
      for (let y = 0.3; y < deckY + 0.9; y += 0.3) {
        const k2 = y / (deckY + 1.0);
        const c0 = lx.clone().setY(y).addScaledVector(run.out, -0.25 * k2);
        tubeTo(c0.clone().addScaledVector(dir, -0.22), c0.clone().addScaledVector(dir, 0.22), 0.95 + k2 * 0.04, false, 0.018);
      }
    }
  });

  // ---------------- solar panels: brackets on the rafters, rails, then the panels ----------------
  const hooks: { m: THREE.Mesh; at: number; piece?: Piece }[] = [];
  const rails: { m: THREE.Mesh; at: number; a: number; len: number; sd: number }[] = [];
  const panels: { m: THREE.Mesh; at: number; home: THREE.Vector3 }[] = [];
  let cellMat: THREE.MeshStandardMaterial | null = null;
  const sunny = slopes[sunSide];
  if (solar) {
    const layout = panelLayout({ ...spec, size: { length: W, depth: D } }, opts.panels!);
    const q = frameOf(sunny);
    const steel = mat("#dfe3e7", { roughness: 0.3, metalness: 0.6 });
    const alu = mat("#c9ced4", { roughness: 0.3, metalness: 0.75 });
    // the panel's face: 6 × 10 cells inside a silver frame
    const cv = document.createElement("canvas");
    cv.width = 120; cv.height = 180;
    const g2 = cv.getContext("2d");
    if (g2) {
      g2.fillStyle = "#cfd4d9"; g2.fillRect(0, 0, 120, 180);
      g2.fillStyle = "#14223a"; g2.fillRect(4, 4, 112, 172);
      g2.strokeStyle = "#3d5479"; g2.lineWidth = 1.2;
      for (let i = 1; i < 6; i++) { g2.beginPath(); g2.moveTo(4 + (i * 112) / 6, 4); g2.lineTo(4 + (i * 112) / 6, 176); g2.stroke(); }
      for (let j = 1; j < 10; j++) { g2.beginPath(); g2.moveTo(4, 4 + (j * 172) / 10); g2.lineTo(116, 4 + (j * 172) / 10); g2.stroke(); }
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    disposables.push(tex);
    cellMat = mat("#ffffff", { map: tex, roughness: 0.2, metalness: 0.4, emissive: "#ffffff", emissiveMap: tex, emissiveIntensity: 0 });
    const frameMat = mat("#c3c9cf", { roughness: 0.35, metalness: 0.7 });
    const backMat = mat("#2b2f33", { roughness: 0.8 });
    const panelGeo = geo(new THREE.BoxGeometry(PANEL.w, 0.035, PANEL.h));
    const faces = [frameMat, frameMat, cellMat, backMat, frameMat, frameMat]; // the cells face up (out of the roof)
    const hookGeo = geo(new THREE.BoxGeometry(0.07, 0.17, 0.1));
    const raft0 = sunny.range(0)[0] + 0.3; // rafters are every 0.6 m from the end of the slope: brackets go on every other one
    const onSlope = pieces.mine.filter((pc) => pc.slope === sunSide);
    const nRails = layout.rows.length * 2, nPanels = layout.rows.reduce((n, r) => n + r.us.length, 0);
    let k = 0;
    layout.rows.forEach((row, ri) => {
      const a = row.us[0] - PANEL.w / 2 - 0.08, b = row.us[row.us.length - 1] + PANEL.w / 2 + 0.08;
      [0.25, 0.75].forEach((f, fi) => {
        const sd = row.sd + PANEL.h * f;
        const order = (ri * 2 + fi) / nRails;
        const us: number[] = [];
        for (let u = raft0 + Math.ceil((a + 0.15 - raft0) / 0.6) * 0.6; u <= b - 0.15; u += 1.2) us.push(u);
        if (us.length < 2) us.splice(0, us.length, a + 0.2, b - 0.2);
        us.forEach((u, hi) => {
          const m = new THREE.Mesh(hookGeo, steel);
          m.quaternion.copy(q);
          m.position.copy(at(sunny, u, sd, 0.17));
          m.castShadow = true;
          m.visible = false;
          scene.add(m);
          // the slate or tile over the bracket, lifted while it goes in
          const p0 = at(sunny, u, sd, 0.1);
          let piece: Piece | undefined, best = Infinity;
          for (const pc of onSlope) { const d = pc.pos.distanceToSquared(p0); if (d < best) { best = d; piece = pc; } }
          hooks.push({ m, at: 0.05 + order * 0.82 + (hi / us.length) * (0.82 / nRails), piece });
        });
        const len = b - a;
        const rm = new THREE.Mesh(geo(new THREE.BoxGeometry(len, 0.045, 0.04)), alu);
        rm.quaternion.copy(q);
        rm.castShadow = true;
        rm.visible = false;
        scene.add(rm);
        rails.push({ m: rm, at: order * 0.8, a, len, sd });
      });
      row.us.forEach((u) => {
        const m = new THREE.Mesh(panelGeo, faces);
        m.quaternion.copy(q);
        const home = at(sunny, u, row.sd + PANEL.h / 2, 0.262);
        m.position.copy(home);
        m.castShadow = true;
        m.receiveShadow = true;
        m.visible = false;
        scene.add(m);
        panels.push({ m, at: (k++ / Math.max(1, nPanels)) * 0.86, home });
      });
    });
    // their roof stays as it is
    oldMesh.forEach((m) => { m.visible = false; });
    ridgeOld.forEach((m) => { m.visible = false; });
    ridgeNew.forEach((r) => { r.m.visible = true; });
    if (lead) lead.visible = true;
    under.visible = false;
  }
  const lifted = [...new Set(hooks.map((h) => h.piece).filter((x): x is Piece => !!x))];

  // ---------------- the clock ----------------
  let t = opts.reduced ? total : 0;
  let running = false;
  let last = 0;
  let raf = 0;
  let userCam = false;
  const listeners: ((t: number, stage: Stage) => void)[] = [];
  const tmp = new THREE.Matrix4(), tp = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), sc = new THREE.Vector3();

  const applySolar = (time: number) => {
    const pH = progressOf(st("hooks"), time), pR = progressOf(st("rails"), time), pP = progressOf(st("panels"), time), pW = progressOf(st("wiring"), time);
    const up = new Map<Piece, number>();
    for (const h of hooks) {
      const k = ease((pH - h.at) / 0.06);
      h.m.visible = k > 0;
      h.m.scale.setScalar(Math.max(0.001, k));
      if (h.piece) up.set(h.piece, Math.max(up.get(h.piece) ?? 0, 1 - Math.min(1, Math.abs(pH - h.at) / 0.06)));
    }
    const nm = newMesh[sunSide];
    for (const pc of lifted) {
      const k = ease(up.get(pc) ?? 0);
      if (k <= 0) nm.setMatrixAt(pc.idx, pc.m);
      else { tp.copy(pc.pos).addScaledVector(pc.n, k * 0.3); tmp.compose(tp, pc.q, one); nm.setMatrixAt(pc.idx, tmp); }
    }
    nm.instanceMatrix.needsUpdate = true;
    for (const r of rails) {
      const k = ease((pR - r.at) / 0.2);
      r.m.visible = k > 0;
      r.m.scale.x = Math.max(0.001, k);
      r.m.position.copy(at(sunny, r.a + (r.len * k) / 2, r.sd, 0.22)); // slid on from the left
    }
    for (const p of panels) {
      const k = ease((pP - p.at) / 0.13);
      p.m.visible = k > 0;
      p.m.position.copy(p.home).addScaledVector(sunny.n, (1 - k) * 0.8);
    }
    if (cellMat) cellMat.emissiveIntensity = 0.32 * Math.sin(Math.PI * pW); // switched on
  };
  const apply = (time: number) => {
    if (solar) applySolar(time); else applyRoof(time);
    applyScaffoldAndCamera(time);
  };
  const applyRoof = (time: number) => {
    const pStrip = progressOf(strip, time), pCover = progressOf(cover, time);
    // old pieces: lift and slide away, top courses first
    pieces.mine.forEach((p, i) => {
      const om = oldMesh[p.slope];
      if (gone.has(i)) { tmp.makeScale(0, 0, 0); om.setMatrixAt(p.idx, tmp); return; }
      const k = ease((pStrip - p.at) / 0.14);
      if (k <= 0) { om.setMatrixAt(p.idx, p.m); return; }
      if (k >= 1) { tmp.makeScale(0, 0, 0); om.setMatrixAt(p.idx, tmp); return; }
      tp.copy(p.pos).addScaledVector(p.n, k * 0.5).add(new THREE.Vector3(0, -k * 0.8, 0));
      sc.set(1 - k * 0.6, 1, 1 - k * 0.6);
      tmp.compose(tp, p.q, sc);
      om.setMatrixAt(p.idx, tmp);
    });
    oldMesh.forEach((m) => { m.instanceMatrix.needsUpdate = true; });
    ridgeOld.forEach((m) => { m.visible = pStrip < 0.08; });
    // new pieces: drop into place, bottom courses first
    pieces.mine.forEach((p, i) => {
      const nm = newMesh[p.slope];
      const k = ease((pCover - newAt[i]) / 0.1);
      if (k <= 0) { tmp.makeScale(0, 0, 0); nm.setMatrixAt(p.idx, tmp); return; }
      if (k >= 1) { nm.setMatrixAt(p.idx, p.m); return; }
      tp.copy(p.pos).addScaledVector(p.n, (1 - k) * 0.6);
      tmp.compose(tp, p.q, one);
      nm.setMatrixAt(p.idx, tmp);
    });
    newMesh.forEach((m) => { m.instanceMatrix.needsUpdate = true; });
    // under the slates
    under.visible = pStrip > 0 && pCover < 1;
    const tim = progressOf(st("timber"), time);
    freshMat.opacity = ease(tim * 1.6);
    const mem = progressOf(st("membrane"), time);
    membrane.forEach((b) => { b.m.visible = mem > b.k / b.n; });
    const bat = progressOf(st("battens"), time);
    battens.forEach((b) => { b.m.visible = bat > b.k / b.n; });
    const rid = progressOf(st("ridge"), time);
    ridgeNew.forEach((r) => { r.m.visible = rid > r.at; });
    if (lead) lead.visible = rid > 0.5;
  };
  const applyScaffoldAndCamera = (time: number) => {
    // scaffold: built up part by part, then taken down top first
    const up = progressOf(st("scaffold"), time), down = Math.min(1, progressOf(st("done"), time) * 1.35);
    let any = false;
    for (const pt of parts) {
      const k = ease((up - pt.order * 0.9) / 0.1) * (1 - ease((down - (1 - pt.order) * 0.85) / 0.12));
      pt.m.visible = k > 0.001;
      if (!pt.m.visible) continue;
      any = true;
      if (pt.grow) { pt.m.scale.set(1, Math.max(0.001, k), 1); pt.m.position.y = pt.grow.y0 + (pt.grow.len * k) / 2; }
      else if (pt.tube) pt.m.scale.set(1, Math.max(0.001, k), 1);
      else pt.m.scale.setScalar(Math.max(0.001, k));
    }
    scaff.visible = any;
    // the camera swings slowly round the house
    if (!userCam) {
      const k = time / total;
      const az = THREE.MathUtils.degToRad(-38 + 70 * ease(k)) + (sunSide ? Math.PI : 0); // round the back, for panels on the back
      const el = THREE.MathUtils.degToRad(24 - 6 * ease(k));
      const r = radius * (1 - 0.08 * ease(k));
      camera.position.set(target.x + r * Math.sin(az) * Math.cos(el), target.y + r * Math.sin(el), target.z + r * Math.cos(az) * Math.cos(el));
      camera.lookAt(target);
    }
  };

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(target);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = radius * 0.45;
  controls.maxDistance = radius * 1.5;
  controls.maxPolarAngle = Math.PI / 2 - 0.08;
  controls.addEventListener("start", () => { userCam = true; kick(); });
  controls.addEventListener("change", () => { if (!running) draw(); });

  const resize = () => {
    const w = host.clientWidth || 360, h = host.clientHeight || 270;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    draw();
  };
  let afterDraw: (() => void) | null = null;
  let recording = false; // while a video is being made, play / pause / seek do nothing (a pause would cut it short)
  const draw = () => { renderer.render(scene, camera); afterDraw?.(); };
  const frameLoop = (now: number) => {
    raf = 0;
    const dt = Math.min(0.25, (now - last) / 1000); // real time, even on a slow phone (but no jump after a tab switch)
    last = now;
    if (running) {
      t = Math.min(total + 0.6, t + dt);
      if (t >= total + 0.6) running = false;
    }
    apply(Math.min(t, total));
    if (userCam) controls.update();
    draw();
    const stage = stageAt(stages, Math.min(t, total - 0.001));
    listeners.forEach((f) => f(Math.min(t, total), stage));
    if (running || userCam) raf = requestAnimationFrame(frameLoop);
  };
  const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frameLoop); } };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();
  apply(t);
  draw();
  // stop drawing while the 3D view is off screen
  let idle: ReturnType<typeof setTimeout> | undefined;
  controls.addEventListener("end", () => { clearTimeout(idle); idle = setTimeout(() => { if (!running) { userCam = userCam; cancelAnimationFrame(raf); raf = 0; } }, 1500); });

  return {
    stages, total,
    play(from) { if (recording) return; if (from !== undefined || t >= total) { t = from ?? 0; userCam = false; } running = true; kick(); },
    pause() { if (!recording) running = false; },
    seek(x) { if (recording) return; running = false; t = Math.max(0, Math.min(total, x)); userCam = false; apply(t); draw(); listeners.forEach((f) => f(t, stageAt(stages, Math.min(t, total - 0.001)))); },
    playing: () => running,
    onTick(cb) { listeners.push(cb); },
    async record({ brand, caption }) {
      // Replays from the start into a video: the 3D view with the step caption and the roofer's name drawn on top
      const Rec = typeof MediaRecorder === "undefined" ? null : MediaRecorder;
      const type = Rec ? ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find((x) => Rec.isTypeSupported(x)) : undefined;
      if (!Rec || !type) return null;
      const out = document.createElement("canvas");
      out.width = canvas.width; out.height = canvas.height;
      const g = out.getContext("2d");
      if (!g || !("captureStream" in out)) return null;
      const px = out.width / 360;
      afterDraw = () => {
        g.drawImage(canvas, 0, 0);
        const text = caption(Math.min(t, total));
        g.font = `600 ${Math.round(13 * px)}px system-ui, sans-serif`;
        const w = g.measureText(text).width + 22 * px;
        g.fillStyle = "rgba(15,23,32,0.78)";
        g.beginPath(); g.roundRect(10 * px, out.height - 40 * px, w, 28 * px, 14 * px); g.fill();
        g.fillStyle = "#fff"; g.fillText(text, 21 * px, out.height - 21 * px);
        g.font = `700 ${Math.round(12 * px)}px system-ui, sans-serif`;
        const bw = g.measureText(brand).width + 18 * px;
        g.fillStyle = "rgba(255,255,255,0.88)";
        g.beginPath(); g.roundRect(10 * px, 10 * px, bw, 24 * px, 12 * px); g.fill();
        g.fillStyle = "#0f1720"; g.fillText(brand, 19 * px, 27 * px);
        g.fillStyle = "rgba(255,255,255,0.35)"; g.fillRect(0, out.height - 4 * px, out.width, 4 * px);
        g.fillStyle = "#ffffff"; g.fillRect(0, out.height - 4 * px, out.width * Math.min(1, t / total), 4 * px);
      };
      const stream = (out as HTMLCanvasElement).captureStream(30);
      const rec = new Rec(stream, { mimeType: type, videoBitsPerSecond: 4_000_000 });
      const chunks: Blob[] = [];
      rec.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data); };
      const done = new Promise<Blob>((ok) => { rec.onstop = () => ok(new Blob(chunks, { type: type.split(";")[0] })); });
      t = 0; userCam = false; apply(0); draw();
      recording = true;
      rec.start(250);
      running = true; kick();
      await new Promise<void>((ok) => { const wait = () => (running ? setTimeout(wait, 100) : ok()); wait(); });
      await new Promise((ok) => setTimeout(ok, 400));
      recording = false;
      rec.stop();
      const blob = await done;
      afterDraw = null;
      stream.getTracks().forEach((x) => x.stop());
      return blob;
    },
    dispose() {
      running = false;
      cancelAnimationFrame(raf);
      clearTimeout(idle);
      ro.disconnect();
      controls.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      renderer.forceContextLoss(); // give the browser its 3D slot back (it only allows a few at once)
      canvas.remove();
    },
  };
}
