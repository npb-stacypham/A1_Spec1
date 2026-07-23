const CANVAS_W = 1920;
const CANVAS_H = 1080;

let shadowImage;
let streetPhotos = [];
let itemPhotos   = [];

let useShadowImage = false; // true after preload
let useStreetPhoto = false;
let useItemPhotos  = false;

let shadowLayer;
let streetLayer;
let shadowCenter;
let shadowRadius;

let wanderPaths = [];
let occupiedFootprints = []; // footprint already placed, in case need to avoid overlap
let obstacleY1, obstacleY2, obstacleHalfWidth; // combined obstacle area for shadow + text
let labelY; // y-position of the text below the shadow
let placedItems = [];

const NUM_WANDER_PATHS_MIN = 16;
const NUM_WANDER_PATHS_MAX = 24;
const MIN_FOOTPRINTS_PER_PATH = 5;  // <5 footprints -> no path
const NUM_ITEM_CANDIDATES = 18; // pick 18 candidates, filter to 6 items to place
const NUM_ITEMS = 6; // max items to place inside shadow
const LABEL_TEXT_SIZE = 58;
const LABEL_TEXT = 'BE THE ONE\nWHO STEP IN';

function preload() {
  // if img cant be read> use noise from p5js to generate texture
  ['assets/shadow.png', 'assets/shadow_1.png', 'assets/shadow_1.jpg', 'assets/shadow_1.jpeg'].forEach(path => {
    loadImage(path,
      img => {
        if (!shadowImage) shadowImage = img;
      },
      () => {}); // if cant read the image, do nothing (empty function)
  });
  for (let i = 1; i <= 6; i++) {
    loadImage('assets/street_' + i + '.jpeg',
      img => streetPhotos.push(img),
      () => {});
  }
  for (let i = 1; i <= 13; i++) {
    loadImage('assets/item_' + i + '.png',
      img => itemPhotos.push(img),
      () => {});
  }
}

function setup() {
  const canvas = createCanvas(CANVAS_W, CANVAS_H); // make different layers for street, shadow, footprints, items, label
  canvas.parent('artwork-canvas');

  useShadowImage = !!shadowImage; // if shadow.png loads, use it; else fallback to procedural
  useStreetPhoto = streetPhotos.length > 0;
  useItemPhotos  = itemPhotos.length > 0;

  noLoop();
  regenerate();
}

function draw() {
  image(streetLayer, 0, 0); // 0,0 = top left corner, image = draw
  image(shadowLayer, 0, 0);

  wanderPaths.forEach(p => p.draw()); // ex: wanderPaths = [path1,path2,path3]; --> path1.draw(),... 
  // --> p.draw() means each path in wanderPaths array, call draw() method of FootprintPath class 
  placedItems.forEach(it => it.draw());

  drawLabel();
}

// Press SPACE to generate another variation with new shadow, texture, items, and paths.
function keyPressed() {
  if (key === ' ') {
    regenerate();
    return false;
  }
}

function regenerate() {
  buildShadowLayer();
  buildStreetLayer();
  buildFootprintPaths();
  buildItems();
  redraw();
}

// ---------------------------------------------------------------------
// LAYER 1 - STREET TEXTURE
// ---------------------------------------------------------------------
function buildStreetLayer() {
  streetLayer = createGraphics(CANVAS_W, CANVAS_H);

  if (useStreetPhoto) {
    let src = pick(streetPhotos);
    let cropW = min(src.width, CANVAS_W); //take the smaller of the two values, src.width or CANVAS_W
    let cropH = min(src.height, CANVAS_H);
    let cx = floor(random(0, max(1, src.width - cropW))); //random crop cordination of the image
    let cy = floor(random(0, max(1, src.height - cropH)));
    let crop = src.get(cx, cy, cropW, cropH); // crop the image to the random coordinates
    streetLayer.image(crop, 0, 0, CANVAS_W, CANVAS_H);

    streetLayer.push();
    streetLayer.blendMode(MULTIPLY);
    streetLayer.noStroke();
    streetLayer.fill(0, 0, 0, 130); //28, 26, 30, 130 means the color of the street layer, 28 = red, 26 = green, 30 = blue, 130 = alpha (transparency)
    streetLayer.rect(0, 0, CANVAS_W, CANVAS_H);
    streetLayer.pop(); // pop means to restore the previous drawing state, so that the next drawing commands are not affected by the blend mode and fill color set above
  } else {
    // cant find image -> fallback to procedural noise texture
    streetLayer.background(26, 25, 28);
    streetLayer.noStroke();
    let cell = 6;
    for (let x = 0; x < CANVAS_W; x += cell) {
      for (let y = 0; y < CANVAS_H; y += cell) {
        let n = noise(x * 0.01, y * 0.01);
        let v = 22 + n * 30;
        streetLayer.fill(v, v - 1, v + 1, 180);
        streetLayer.rect(x, y, cell, cell);
      }
    }
  }
}

// ---------------------------------------------------------------------
// LAYER 2 - SHADOW SILHOUETTE
// ---------------------------------------------------------------------
function buildShadowLayer() {
  shadowLayer = createGraphics(CANVAS_W, CANVAS_H);

  if (useShadowImage) {
    let src = shadowImage;

    let scaleF = min(CANVAS_W * 0.6 / src.width, CANVAS_H * 0.6 / src.height);
    let dw = src.width * scaleF;
    let dh = src.height * scaleF;
    let dx = CANVAS_W / 2 - dw / 2;
    let dy = CANVAS_H * 0.55 - dh / 2;

    shadowLayer.image(src, dx, dy, dw, dh);
    shadowCenter = createVector(CANVAS_W / 2, CANVAS_H * 0.55);
    shadowRadius = max(dw, dh) * 0.42;

  } else {
    // Procedural fallback: one tilted blob that changes each time regenerate() runs.
    shadowCenter = createVector(CANVAS_W / 2 + random(-40, 40), CANVAS_H * 0.55);
    let n = 14;
    let baseW = random(260, 340);
    let baseH = random(90, 130);
    let pts = [];
    for (let i = 0; i < n; i++) {
      let a = map(i, 0, n, 0, TWO_PI);
      let wob = 1 + noise(cos(a) * 2 + 10, sin(a) * 2 + 10) * 0.6;
      let x = shadowCenter.x + cos(a) * baseW * wob;
      let y = shadowCenter.y + sin(a) * baseH * wob * 0.6;
      pts.push(createVector(x, y));
    }

    shadowLayer.push();
    shadowLayer.noStroke();
    shadowLayer.fill(20, 20, 24, 235);
    shadowLayer.beginShape();
    shadowLayer.curveVertex(pts[n - 1].x, pts[n - 1].y);
    pts.forEach(p => shadowLayer.curveVertex(p.x, p.y));
    shadowLayer.curveVertex(pts[0].x, pts[0].y);
    shadowLayer.curveVertex(pts[1].x, pts[1].y);
    shadowLayer.endShape(CLOSE);
    shadowLayer.pop();

    shadowRadius = baseW * 1.05;
  }
}

// ---------------------------------------------------------------------
// FOOTPRINT - vector shoe print, no image needed
// ---------------------------------------------------------------------
function drawFootprint(x, y, angle, scl, alpha) {
  push();
  translate(x, y);
  rotate(angle);
  scale(scl * 1.3);
  noStroke();
  fill(0, 0, 0, alpha);

  // Shoe-print shape only; path placement and display behavior stay unchanged.
  rect(-12, -32, 24, 44, 13);
  rect(-10, 8, 20, 18, 5);

  blendMode(MULTIPLY);
  fill(200, 200, 200, alpha * 0.28);  
  rect(-7, -24, 14, 27, 8);
  rect(-8, 13, 16, 8, 3);
  blendMode(BLEND);
  pop();
  resetMatrix(); // Keep transforms from carrying over between calls.
}

// ---------------------------------------------------------------------
// LAYER 3 & 5 - FOOTPRINT PATHS (class-based)
// ---------------------------------------------------------------------
class FootprintPath {
  constructor(startPt, endPt, avoidSide, rankOnSide) {
    this.startPt = startPt;     // entry point on the canvas edge
    this.endPt = endPt;         // exit point on the canvas edge
    this.avoidSide = avoidSide; // direction vector used to push the path away from shadow/text
    this.rankOnSide = rankOnSide; // rank used to separate paths avoiding the same side
    this.seedOffset = random(1000);
    this.curveAmp = random(60, 190);
    this.curveWaves = random(0.7, 2.2);
    this.curvePhase = random(TWO_PI);
    this.noiseAmp = random(20, 75);
    this.spacing = random(52, 68);
    this.laneOffset = (rankOnSide - 2) * 42 + random(-18, 18);
    this.stamps = []; // {x, y, angle}
    this.build();
  }

  build() {
    // Each path has its own direction: vertical, horizontal, or diagonal.
    // Control points use sine waves and noise so the curves feel naturally uneven.
    let segs = floor(random(6, 10));
    let ctrl = [];
    let travel = p5.Vector.sub(this.endPt, this.startPt);
    let perp = createVector(-travel.y, travel.x).normalize();

    for (let i = 0; i <= segs; i++) {
      let t = i / segs;
      let baseX = lerp(this.startPt.x, this.endPt.x, t);
      let baseY = lerp(this.startPt.y, this.endPt.y, t);
      let wave = sin(t * TWO_PI * this.curveWaves + this.curvePhase) * this.curveAmp;
      let wobble = (noise(t * 3.8, this.seedOffset) - 0.5) * this.noiseAmp;
      let bend = wave + wobble + this.laneOffset;
      let x = baseX + perp.x * bend;
      let y = baseY + perp.y * bend;

      let baseAvoidR = clearRadius2D(x, y);
      if (baseAvoidR > 0) {
        let avoidR = baseAvoidR + this.rankOnSide * 28;
        let fromCenter = createVector(x - shadowCenter.x, y - obstacleCenterY());
        if (fromCenter.mag() < 0.01) fromCenter = this.avoidSide.copy();
        fromCenter.normalize();
        let target = createVector(shadowCenter.x, obstacleCenterY()).add(fromCenter.mult(avoidR));
        x = lerp(x, target.x, 0.85);
        y = lerp(y, target.y, 0.85);
      }
      ctrl.push(createVector(x, y));
    }

    // samplePath uses curvePoint (Catmull-Rom) for smooth curves instead of sharp segments.
    let curvePts = samplePath(ctrl, 150);
    let accumulated = 0;

    for (let i = 1; i < curvePts.length; i++) {
      accumulated += dist(curvePts[i - 1].x, curvePts[i - 1].y, curvePts[i].x, curvePts[i].y);
      if (accumulated >= this.spacing) {
        accumulated = accumulated % this.spacing;
        let dirAngle = atan2(curvePts[i].y - curvePts[i - 1].y, curvePts[i].x - curvePts[i - 1].x);
        let footAngle = dirAngle + HALF_PI;
        // Single-line display: stamps sit directly on the curve without alternating left/right.
        let fx = curvePts[i].x;
        let fy = curvePts[i].y;

        // Second safety pass: Catmull-Rom can slightly overshoot control points,
        // so remove any stamp that still lands inside the shadow/text obstacle.
        if (!insideObstacle(fx, fy) && !overlapsExistingFootprint(fx, fy)) {
          this.stamps.push({ x: fx, y: fy, angle: footAngle });
        }
      }
    }

    this.stamps = removeShortFootprintSegments(this.stamps, this.spacing * 2.25, MIN_FOOTPRINTS_PER_PATH);
  }

  draw() {
    this.stamps.forEach((s, idx) => {
      let fade = map(idx, 0, max(1, this.stamps.length - 1), 55, 190);
      drawFootprint(s.x, s.y, s.angle, 0.9, fade);
    });
  }
}


function buildFootprintPaths() {
  // Measure the text first so the obstacle can combine shadow + label into one block.
  // Paths avoid the entire block, not just the shadow.
  textFont('monospace');
  textStyle(BOLD);
  textSize(LABEL_TEXT_SIZE);
  let textW = max(textWidth('BE THE ONE'), textWidth('WHO STEP IN'));

  labelY = shadowCenter.y + shadowRadius * 1.15 + 26; // text sits closer to the shadow
  obstacleY1 = shadowCenter.y - shadowRadius * 1.15;  // top of obstacle area
  obstacleY2 = labelY + LABEL_TEXT_SIZE * 1.25;        // bottom of obstacle area
  obstacleHalfWidth = max(shadowRadius * 1.15, textW / 2 + 64);

  let numPaths = floor(random(NUM_WANDER_PATHS_MIN, NUM_WANDER_PATHS_MAX + 1));

  wanderPaths = [];
  occupiedFootprints = [];
  for (let i = 0; i < numPaths; i++) {
    let path = null;
    for (let attempt = 0; attempt < 6; attempt++) {
      let route = randomRoute(i, numPaths);
      let midX = (route.start.x + route.end.x) * 0.5;
      let side = midX < shadowCenter.x ? -1 : 1;

      // Rank paths on the same side from center outward.
      // This increases avoidance spacing so lanes on the same side do not overlap.
      let rank = floor(i / 2) % 5;
      let avoidSide = createVector(side, random(-0.35, 0.35)).normalize();

      path = new FootprintPath(route.start, route.end, avoidSide, rank);
      if (path.stamps.length >= 14 || attempt === 5) break;
    }
    if (path.stamps.length >= MIN_FOOTPRINTS_PER_PATH) {
      wanderPaths.push(path);
      rememberPathFootprints(path);
    }
  }
}

function randomRoute(i, total) {
  let edgePair = pick([
    ['top', 'bottom'], ['bottom', 'top'],
    ['left', 'right'], ['right', 'left'],
    ['top', 'right'], ['top', 'left'],
    ['bottom', 'right'], ['bottom', 'left'],
    ['left', 'bottom'], ['right', 'bottom'],
    ['left', 'top'], ['right', 'top']
  ]);

  // Top/bottom paths still distribute positions evenly, while entry/exit direction is randomized.
  let laneT = (i + random(0.15, 0.85)) / total;
  return {
    start: edgePoint(edgePair[0], laneT),
    end: edgePoint(edgePair[1], constrain(laneT + random(-0.22, 0.22), 0.02, 0.98))
  };
}

function edgePoint(edge, t) {
  let over = 70;
  if (edge === 'top') return createVector(lerp(-over, CANVAS_W + over, t), -over);
  if (edge === 'bottom') return createVector(lerp(-over, CANVAS_W + over, t), CANVAS_H + over);
  if (edge === 'left') return createVector(-over, lerp(-over, CANVAS_H + over, t));
  return createVector(CANVAS_W + over, lerp(-over, CANVAS_H + over, t));
}

// Horizontal avoidance radius at a given y-position.
// It is zero far from the obstacle, grows to obstacleHalfWidth inside the obstacle,
// and uses a margin for a smooth transition.
function clearRadius(y) {
  let margin = 90;
  if (y < obstacleY1 - margin || y > obstacleY2 + margin) return 0;
  if (y >= obstacleY1 && y <= obstacleY2) return obstacleHalfWidth;
  if (y < obstacleY1) return map(y, obstacleY1 - margin, obstacleY1, 0, obstacleHalfWidth);
  return map(y, obstacleY2, obstacleY2 + margin, obstacleHalfWidth, 0);
}

function clearRadius2D(x, y) {
  let cx = shadowCenter.x;
  let cy = obstacleCenterY();
  let rx = obstacleHalfWidth + 70;
  let ry = (obstacleY2 - obstacleY1) * 0.5 + 90;
  let nx = abs(x - cx) / rx;
  let ny = abs(y - cy) / ry;
  let d = sqrt(nx * nx + ny * ny);
  if (d >= 1) return 0;
  return map(d, 1, 0, max(rx, ry) * 0.35, max(rx, ry));
}

function obstacleCenterY() {
  return (obstacleY1 + obstacleY2) * 0.5;
}

function insideObstacle(x, y) {
  if (y < obstacleY1 || y > obstacleY2) return false;
  return abs(x - shadowCenter.x) < obstacleHalfWidth;
}

function overlapsExistingFootprint(x, y) {
  let minGap = 62;
  for (let i = 0; i < occupiedFootprints.length; i++) {
    let other = occupiedFootprints[i];
    if (dist(x, y, other.x, other.y) < minGap) return true;
  }
  return false;
}

function rememberFootprint(x, y) {
  occupiedFootprints.push(createVector(x, y));
}

function rememberPathFootprints(path) {
  path.stamps.forEach(s => rememberFootprint(s.x, s.y));
}

function removeShortFootprintSegments(stamps, maxGap, minCount) {
  let kept = [];
  let segment = [];

  for (let i = 0; i < stamps.length; i++) {
    let current = stamps[i];
    let previous = segment[segment.length - 1];
    if (previous && dist(current.x, current.y, previous.x, previous.y) > maxGap) {
      if (segment.length >= minCount) kept = kept.concat(segment);
      segment = [];
    }
    segment.push(current);
  }

  if (segment.length >= minCount) kept = kept.concat(segment);
  return kept;
}

function samplePath(ctrl, n) {
  // Catmull-Rom (curvePoint) instead of straight lerp creates smooth curves.
  // Add one point at the start/end so curvePoint has four points at the edges.
  let padded = [ctrl[0]].concat(ctrl, [ctrl[ctrl.length - 1]]);
  let segCount = padded.length - 3;
  let stepsPerSeg = max(2, floor(n / segCount));

  let pts = [];
  for (let i = 0; i < segCount; i++) {
    let a = padded[i], b = padded[i + 1], c = padded[i + 2], d = padded[i + 3];
    for (let s = 0; s < stepsPerSeg; s++) {
      let t = s / stepsPerSeg; // t always stays within [0, 1), so modulo is not needed.
      let x = curvePoint(a.x, b.x, c.x, d.x, t);
      let y = curvePoint(a.y, b.y, c.y, d.y, t);
      pts.push(createVector(x, y));
    }
  }
  pts.push(ctrl[ctrl.length - 1]);
  return pts;
}

// ---------------------------------------------------------------------
// LAYER 4 - PERSONAL ITEMS (class + filter)
// ---------------------------------------------------------------------
class Item {
  constructor(x, y, angle, scaleF, photo) {
    this.x = x;
    this.y = y;
    this.angle = angle;
    this.scaleF = scaleF;
    this.photo = photo;
  }

  overlaps(other, minD) {
    return dist(this.x, this.y, other.x, other.y) < minD;
  }

  draw() {
    push();
    translate(this.x, this.y);
    rotate(this.angle);

    if (this.photo) {
      imageMode(CENTER);
      tint(255, 235);
      image(this.photo, 0, 0, this.photo.width * this.scaleF, this.photo.height * this.scaleF);
      noTint();
    } else {
      // Procedural fallback: an abstract mark standing in for a real object.
      noStroke();
      fill(0, 0, 0, 210);
      ellipse(0, 0, 30 * this.scaleF, 18 * this.scaleF);
      stroke(0, 0, 0, 180);
      strokeWeight(1.5);
      line(-14 * this.scaleF, 0, 14 * this.scaleF, 0);
    }
    pop();
  }
}

function buildItems() {
  let candidates = [];
  for (let i = 0; i < NUM_ITEM_CANDIDATES; i++) {
    let a = random(TWO_PI);
    let r = random(shadowRadius * 0.15, shadowRadius * 0.85);
    let x = shadowCenter.x + cos(a) * r;
    let y = shadowCenter.y + sin(a) * r * 0.55;
    let photo = useItemPhotos ? pick(itemPhotos) : null;
    candidates.push(new Item(x, y, random(TWO_PI), random(0.35, 0.7), photo));
  }

  placedItems = [];
  candidates.forEach(c => {
    let overlapping = placedItems.filter(p => c.overlaps(p, 70)); // week08: filter
    if (overlapping.length === 0 && placedItems.length < NUM_ITEMS) {
      placedItems.push(c);
    }
  });
}

// ---------------------------------------------------------------------
// LABEL - fixed below the shadow, inside the obstacle area avoided by every path
// ---------------------------------------------------------------------
function drawLabel() {
  push();
  noStroke();
  textFont('monospace');
  textStyle(BOLD);
  textSize(LABEL_TEXT_SIZE);
  textLeading(LABEL_TEXT_SIZE * 0.82);
  textAlign(CENTER, CENTER);

  drawingContext.shadowColor = 'rgba(0, 0, 0, 0.32)';
  drawingContext.shadowBlur = 2;
  drawingContext.shadowOffsetY = 1;
  fill(10, 10, 12, 130);
  text(LABEL_TEXT, shadowCenter.x + 2, labelY + 2);

  blendMode(OVERLAY);
  drawingContext.shadowColor = 'rgba(0, 0, 0, 0)';
  drawingContext.shadowBlur = 0;
  drawingContext.shadowOffsetY = 0;
  fill(232, 211, 176, 220);
  text(LABEL_TEXT, shadowCenter.x, labelY);

  blendMode(BLEND);
  fill(224, 203, 166, 185);
  text(LABEL_TEXT, shadowCenter.x, labelY);

  pop();
}

// ---------------------------------------------------------------------
// HELPER
// ---------------------------------------------------------------------
function pick(arr) {
  return arr[floor(random(arr.length))]; // week04: Math.floor + pick
}
