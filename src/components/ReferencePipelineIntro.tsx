import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

interface ReferencePipelineIntroProps {
  onComplete: () => void;
}

interface PointCloud {
  points: THREE.Points;
  positions: Float32Array;
  colors: Float32Array;
  geometry: THREE.BufferGeometry;
}

interface PipelineScene {
  scene: THREE.Scene;
  update: (time: number, fit: number, camera: THREE.PerspectiveCamera) => number;
}

const duration = 20;
const stageCaptions: [number, string][] = [
  [0.5, "Every document. One pipeline."],
  [2.4, "Upload"],
  [5.6, "Chunk"],
  [8.9, "Embed"],
  [12.2, "Retrieve"],
  [15.2, "Answer, with sources"],
];
const stageNames = ["Files", "Chunks", "Vectors", "Retrieval"];
const stageColors = [0x38e0ff, 0xffb347, 0x8b7cff, 0xff5d73, 0x34d399];

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const smoothStep = (start: number, end: number, value: number) => {
  const progress = clamp((value - start) / (end - start));
  return progress * progress * (3 - 2 * progress);
};
const lerp = (from: number, to: number, progress: number) => from + (to - from) * progress;

function createPointCloud(
  count: number,
  size: number,
  opacity: number,
  texture: THREE.Texture,
): PointCloud {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    size,
    map: texture,
    vertexColors: true,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return { points, positions, colors, geometry };
}

function createTextSprite(
  text: string,
  fontSize: number,
  color: string,
  scale: number,
  glow: number,
): THREE.Sprite {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D context is unavailable for the intro.");

  context.font = `700 ${fontSize}px "Bricolage Grotesque", Manrope, Arial, sans-serif`;
  const padding = 24;
  canvas.width = Math.ceil(context.measureText(text).width) + padding * 2;
  canvas.height = fontSize + padding * 2;
  const textContext = canvas.getContext("2d");
  if (!textContext) throw new Error("Canvas 2D context is unavailable for the intro.");
  textContext.font = `700 ${fontSize}px "Bricolage Grotesque", Manrope, Arial, sans-serif`;
  textContext.textAlign = "center";
  textContext.textBaseline = "middle";
  textContext.shadowColor = color;
  textContext.shadowBlur = glow;
  textContext.fillStyle = color;
  textContext.fillText(text, canvas.width / 2, canvas.height / 2 + fontSize * 0.04);

  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  sprite.scale.set(scale * canvas.width / canvas.height, scale, 1);
  return sprite;
}

function createPageTexture(seed: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 340;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D context is unavailable for the intro.");

  context.fillStyle = "#000";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = "rgba(56,224,255,.6)";
  context.lineWidth = 3;
  context.strokeRect(2, 2, 252, 336);
  context.fillStyle = "rgba(56,224,255,.9)";
  context.fillRect(22, 34, 90, 9);
  let y = 64;
  const highlight = 5 + seed % 4;
  for (let line = 0; line < 14; line += 1) {
    context.fillStyle = line === highlight ? "#38e0ff" : "rgba(255,255,255,.22)";
    context.shadowColor = line === highlight ? "#38e0ff" : "transparent";
    context.shadowBlur = line === highlight ? 12 : 0;
    context.fillRect(22, y, 120 + ((line * 53 + seed * 37) % 100), 7);
    y += 20;
  }
  return new THREE.CanvasTexture(canvas);
}

function createPipelineScene(dotTexture: THREE.Texture): PipelineScene {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x000000, 0.011);
  const gatePositions = [0, -45, -90, -135];
  const gateEffects: { group: THREE.Group; halo: THREE.Sprite }[] = [];

  stageNames.forEach((name, index) => {
    const color = stageColors[index];
    const group = new THREE.Group();
    const rings = new THREE.Group();
    group.position.z = gatePositions[index];
    rings.add(new THREE.Mesh(
      new THREE.TorusGeometry(7, 0.24, 16, 140),
      new THREE.MeshBasicMaterial({ color }),
    ));
    rings.add(new THREE.Mesh(
      new THREE.TorusGeometry(5.4, 0.05, 8, 120),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5 }),
    ));

    const ticks: number[] = [];
    for (let tick = 0; tick < 36; tick += 1) {
      const angle = tick / 36 * Math.PI * 2;
      ticks.push(
        Math.cos(angle) * 7.7, Math.sin(angle) * 7.7, 0,
        Math.cos(angle) * 8.6, Math.sin(angle) * 8.6, 0,
      );
    }
    const tickGeometry = new THREE.BufferGeometry();
    tickGeometry.setAttribute("position", new THREE.Float32BufferAttribute(ticks, 3));
    rings.add(new THREE.LineSegments(
      tickGeometry,
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.7 }),
    ));

    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: dotTexture,
      color,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    halo.scale.set(64, 64, 1);
    const label = createTextSprite(name, 80, `#${color.toString(16).padStart(6, "0")}`, 2.4, 24);
    label.position.set(0, 10.4, 0);
    group.add(rings, halo, label);
    scene.add(group);
    gateEffects.push({ group: rings, halo });
  });

  const streakCount = 5200;
  const streakPositions = new Float32Array(streakCount * 6);
  const streakColors = new Float32Array(streakCount * 6);
  const colors = stageColors.map(color => new THREE.Color(color));
  for (let index = 0; index < streakCount; index += 1) {
    const angle = Math.random() * Math.PI * 2;
    const radius = Math.sqrt(Math.random()) * 13 + 1.5;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    const z = 40 - Math.random() * 250;
    const length = 3 + Math.random() * 12;
    const stage = z > 0 ? 0 : z > -45 ? 1 : z > -90 ? 2 : z > -135 ? 3 : 4;
    const color = colors[stage];
    streakPositions.set([x, y, z, x, y, z + length], index * 6);
    streakColors.set([color.r, color.g, color.b, color.r * 0.1, color.g * 0.1, color.b * 0.1], index * 6);
  }
  const streakGeometry = new THREE.BufferGeometry();
  streakGeometry.setAttribute("position", new THREE.BufferAttribute(streakPositions, 3));
  streakGeometry.setAttribute("color", new THREE.BufferAttribute(streakColors, 3));
  scene.add(new THREE.LineSegments(
    streakGeometry,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  ));

  const packetCount = 420;
  const packets = createPointCloud(packetCount, 0.45, 1, dotTexture);
  const packetAngles = Array.from({ length: packetCount }, () => Math.random() * Math.PI * 2);
  const packetRadii = Array.from({ length: packetCount }, () => 2.2 + Math.random() * 9);
  scene.add(packets.points);

  const pageTextures = [0, 1, 2, 3].map(createPageTexture);
  const pageGeometry = new THREE.PlaneGeometry(3, 4);
  const pages: THREE.Mesh[] = [];
  for (let index = 0; index < 14; index += 1) {
    const page = new THREE.Mesh(
      pageGeometry,
      new THREE.MeshBasicMaterial({
        map: pageTextures[index % pageTextures.length],
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
      }),
    );
    const angle = Math.random() * Math.PI * 2;
    const radius = 3.5 + Math.random() * 5;
    page.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 6 + Math.random() * 26);
    page.rotation.set(Math.random(), Math.random(), Math.random() * 6);
    scene.add(page);
    pages.push(page);
  }

  const chunkGeometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.7, 0.55, 0.14));
  const chunks: THREE.LineSegments[] = [];
  for (let index = 0; index < 40; index += 1) {
    const chunk = new THREE.LineSegments(
      chunkGeometry,
      new THREE.LineBasicMaterial({
        color: stageColors[1],
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const angle = index * 2.399;
    const radius = 3.2 + (index % 5) * 1.5;
    chunk.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, -50 - (index % 8) * 4.2);
    chunk.rotation.z = angle;
    scene.add(chunk);
    chunks.push(chunk);
  }

  const vectorCloud = createPointCloud(420, 0.11, 0.95, dotTexture);
  for (let index = 0; index < 420; index += 1) {
    const y = 1 - (index + 0.5) / 420 * 2;
    const radius = Math.sqrt(1 - y * y);
    const angle = index * 2.399;
    const sphereRadius = 2.4 + Math.random() * 1.4;
    const ratio = index / 420;
    const from = new THREE.Color(0x38e0ff);
    const middle = new THREE.Color(0x8b7cff);
    const to = new THREE.Color(0xffb347);
    const color = ratio < 0.5
      ? from.lerp(middle, ratio * 2)
      : middle.lerp(to, (ratio - 0.5) * 2);
    vectorCloud.positions[index * 3] = Math.cos(angle) * radius * sphereRadius;
    vectorCloud.positions[index * 3 + 1] = y * sphereRadius;
    vectorCloud.positions[index * 3 + 2] = Math.sin(angle) * radius * sphereRadius;
    vectorCloud.colors[index * 3] = color.r;
    vectorCloud.colors[index * 3 + 1] = color.g;
    vectorCloud.colors[index * 3 + 2] = color.b;
  }
  vectorCloud.geometry.attributes.position.needsUpdate = true;
  vectorCloud.geometry.attributes.color.needsUpdate = true;

  const query = new THREE.Vector3(1, 0.5, 0.8);
  const nearest = Array.from({ length: 420 }, (_, index) => index)
    .sort((left, right) => {
      const distance = (index: number) => {
        const x = vectorCloud.positions[index * 3] - query.x;
        const y = vectorCloud.positions[index * 3 + 1] - query.y;
        const z = vectorCloud.positions[index * 3 + 2] - query.z;
        return x * x + y * y + z * z;
      };
      return distance(left) - distance(right);
    })
    .slice(0, 6);
  const vectorGroup = new THREE.Group();
  const hitSprites: THREE.Sprite[] = [];
  const queryLinePositions: number[] = [];
  nearest.forEach(index => {
    const x = vectorCloud.positions[index * 3];
    const y = vectorCloud.positions[index * 3 + 1];
    const z = vectorCloud.positions[index * 3 + 2];
    queryLinePositions.push(query.x, query.y, query.z, x, y, z);
    const hit = new THREE.Sprite(new THREE.SpriteMaterial({
      map: dotTexture,
      color: stageColors[3],
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    hit.scale.set(1, 1, 1);
    hit.position.set(x, y, z);
    vectorGroup.add(hit);
    hitSprites.push(hit);
  });
  const queryLines = new THREE.BufferGeometry();
  queryLines.setAttribute("position", new THREE.Float32BufferAttribute(queryLinePositions, 3));
  const queryMaterial = new THREE.LineBasicMaterial({
    color: stageColors[1],
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const querySprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dotTexture,
    color: 0xffffff,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  querySprite.scale.set(1.4, 1.4, 1);
  querySprite.position.copy(query);
  vectorGroup.add(
    vectorCloud.points,
    new THREE.LineSegments(queryLines, queryMaterial),
    querySprite,
  );
  vectorGroup.position.z = -112;
  scene.add(vectorGroup);

  const answerCanvas = document.createElement("canvas");
  answerCanvas.width = 1024;
  answerCanvas.height = 600;
  const answerTexture = new THREE.CanvasTexture(answerCanvas);
  let lastAnswerLength = -1;
  const answer = "A table is in BCNF when every determinant is a candidate key, which removes leftover redundancy.";
  const drawAnswer = (visibleLength: number) => {
    const context = answerCanvas.getContext("2d");
    if (!context) return;
    context.fillStyle = "#000";
    context.fillRect(0, 0, 1024, 600);
    context.strokeStyle = "#38e0ff";
    context.lineWidth = 4;
    context.strokeRect(6, 6, 1012, 588);
    context.fillStyle = "#8b94a0";
    context.font = "500 26px Arial";
    context.fillText("ASK NEXUS", 48, 70);
    context.fillStyle = "#fff";
    context.font = "700 46px Arial";
    context.fillText("What is BCNF normalization?", 48, 140);
    context.font = "400 36px Arial";
    context.fillStyle = "#dff3f8";
    const visibleWords = answer.slice(0, visibleLength).split(" ");
    let line = "";
    let lineY = 230;
    visibleWords.forEach(word => {
      if (context.measureText(`${line}${word}`).width > 930) {
        context.fillText(line, 48, lineY);
        lineY += 50;
        line = "";
      }
      line += `${word} `;
    });
    context.fillText(line, 48, lineY);

    if (visibleLength >= answer.length) {
      context.fillStyle = "#2b2111";
      context.strokeStyle = "#ffb347";
      context.fillRect(48, 470, 470, 50);
      context.strokeRect(48, 470, 470, 50);
      context.fillStyle = "#ffb347";
      context.font = "500 26px Arial";
      context.fillText("DBMS-Normalization-BCNF.pdf · p.14", 66, 505);
      context.fillStyle = "#0a2a22";
      context.strokeStyle = "#34d399";
      context.fillRect(540, 470, 230, 50);
      context.strokeRect(540, 470, 230, 50);
      context.fillStyle = "#34d399";
      context.fillText("Grounded 97%", 562, 505);
    }
    answerTexture.needsUpdate = true;
  };
  drawAnswer(0);
  const answerMaterial = new THREE.MeshBasicMaterial({ map: answerTexture, transparent: true, opacity: 0 });
  const answerCard = new THREE.Mesh(new THREE.PlaneGeometry(16, 9.4), answerMaterial);
  answerCard.position.set(0, 0, -210);
  scene.add(answerCard);
  const finalWordmark = createTextSprite("NEXUS", 120, "#ffffff", 3, 30);
  finalWordmark.position.set(0, 7.6, -210);
  finalWordmark.material.opacity = 0;
  scene.add(finalWordmark);

  return {
    scene,
    update(time, fit, camera) {
      let pulse = 0;
      gateEffects.forEach(({ group, halo }, index) => {
        const distance = Math.abs(camera.position.z - gatePositions[index]);
        const active = Math.max(0, 1 - distance / 10);
        pulse = Math.max(pulse, active);
        group.rotation.z = time * (index % 2 ? 0.5 : -0.5);
        halo.material.opacity = 0.15 + 0.9 * clamp(1 - distance / 22);
      });

      const normalized = clamp(time / 17.4);
      const progress = normalized * normalized * (3 - 2 * normalized) * 0.25 + normalized * 0.75;
      const endZ = -210 + 15 * fit;
      const cameraZ = lerp(40, endZ, progress) - Math.max(0, time - 17.4) * 0.4;
      camera.fov = 60 + 58 * pulse;
      camera.updateProjectionMatrix();
      camera.position.set(
        Math.sin(time * 7) * 0.05 * (1 + pulse * 9),
        Math.cos(time * 5) * 0.04 * (1 + pulse * 9),
        cameraZ,
      );
      camera.lookAt(0, 0, cameraZ - 30);
      camera.rotation.z += Math.sin(time * 0.7) * 0.04;

      for (let index = 0; index < packetCount; index += 1) {
        const z = -210 + ((time * 30 + index * (250 / packetCount)) % 250);
        const angle = packetAngles[index] + z * 0.045;
        packets.positions[index * 3] = Math.cos(angle) * packetRadii[index];
        packets.positions[index * 3 + 1] = Math.sin(angle) * packetRadii[index];
        packets.positions[index * 3 + 2] = z;
        const stage = z > 0 ? 0 : z > -45 ? 1 : z > -90 ? 2 : z > -135 ? 3 : 4;
        packets.colors[index * 3] = colors[stage].r;
        packets.colors[index * 3 + 1] = colors[stage].g;
        packets.colors[index * 3 + 2] = colors[stage].b;
      }
      packets.geometry.attributes.position.needsUpdate = true;
      packets.geometry.attributes.color.needsUpdate = true;
      pages.forEach((page, index) => {
        page.rotation.x += 0.004 + index * 0.0002;
        page.rotation.y += 0.006;
      });
      chunks.forEach((chunk, index) => {
        chunk.rotation.y = time * 0.8 + index;
        chunk.rotation.x = time * 0.3;
      });
      vectorGroup.rotation.y = time * 0.4;
      queryMaterial.opacity = smoothStep(10.2, 11.5, time) * 0.9;
      hitSprites.forEach((hit, index) => {
        hit.material.opacity = smoothStep(10.6 + index * 0.15, 11.6 + index * 0.15, time)
          * (0.7 + 0.3 * Math.sin(time * 8 + index));
      });
      answerMaterial.opacity = smoothStep(14, 15.5, time);
      finalWordmark.material.opacity = smoothStep(16.5, 18, time);
      const visibleLength = Math.max(0, Math.min(answer.length, Math.floor((time - 15.6) * 30)));
      if (visibleLength !== lastAnswerLength) {
        lastAnswerLength = visibleLength;
        drawAnswer(visibleLength);
      }
      return Math.max(0, pulse - 0.3) * 0.55;
    },
  };
}

function disposeScene(scene: THREE.Scene) {
  scene.traverse(object => {
    if (object instanceof THREE.Sprite) {
      object.material.map?.dispose();
      object.material.dispose();
      return;
    }
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.LineSegments)) return;
    object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach(material => {
      const map = "map" in material ? material.map : null;
      map?.dispose();
      material.dispose();
    });
  });
}

export function ReferencePipelineIntro({ onComplete }: ReferencePipelineIntroProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const noiseRef = useRef<HTMLCanvasElement>(null);
  const captionRef = useRef<HTMLDivElement>(null);
  const stageTextRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const fadeRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const letterboxRef = useRef<HTMLDivElement>(null);
  const finishRef = useRef<() => void>(() => undefined);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const noiseCanvas = noiseRef.current;
    const noiseContext = noiseCanvas?.getContext("2d");
    if (!canvas || !noiseCanvas || !noiseContext) {
      console.warn("The NEXUS intro could not create its canvas and will be skipped.");
      onComplete();
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onComplete();
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    } catch (error) {
      console.warn("WebGL is unavailable; skipping the NEXUS intro.", error);
      onComplete();
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setClearColor(0x000000, 1);
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 700);
    let fit = 1;
    let frame = 0;
    let frameCount = 0;
    let finished = false;
    let completionTimer = 0;
    let startedAt = performance.now();

    const resize = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      fit = Math.max(1, 1.78 / camera.aspect);
      camera.updateProjectionMatrix();
    };
    resize();

    const dotCanvas = document.createElement("canvas");
    dotCanvas.width = 64;
    dotCanvas.height = 64;
    const dotContext = dotCanvas.getContext("2d");
    if (!dotContext) {
      renderer.dispose();
      console.warn("The NEXUS intro could not create its particle texture and will be skipped.");
      onComplete();
      return;
    }
    const dotGradient = dotContext.createRadialGradient(32, 32, 0, 32, 32, 32);
    dotGradient.addColorStop(0, "rgba(255,255,255,1)");
    dotGradient.addColorStop(0.25, "rgba(255,255,255,.6)");
    dotGradient.addColorStop(1, "rgba(255,255,255,0)");
    dotContext.fillStyle = dotGradient;
    dotContext.fillRect(0, 0, 64, 64);
    const dotTexture = new THREE.CanvasTexture(dotCanvas);
    dotTexture.anisotropy = 4;

    let pipeline: PipelineScene;
    try {
      pipeline = createPipelineScene(dotTexture);
    } catch (error) {
      renderer.dispose();
      dotTexture.dispose();
      console.warn("The NEXUS pipeline intro could not be initialized and will be skipped.", error);
      onComplete();
      return;
    }

    const finish = () => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(frame);
      setLeaving(true);
      completionTimer = window.setTimeout(onComplete, 1000);
    };
    finishRef.current = finish;

    const updateIntroText = (time: number) => {
      const caption = stageCaptions.find(([start]) => time >= start && time < start + 3)?.[1] ?? "";
      if (captionRef.current) {
        captionRef.current.textContent = caption;
        captionRef.current.classList.toggle("is-visible", Boolean(caption));
      }

      let stage = "";
      let opacity = 0;
      let scale = 1;
      for (let index = 1; index < 5; index += 1) {
        const elapsed = time - stageCaptions[index][0];
        if (elapsed > 0 && elapsed < 1.4) {
          stage = stageCaptions[index][1];
          opacity = smoothStep(0, 0.12, elapsed) * (1 - smoothStep(0.9, 1.4, elapsed));
          scale = 1 + elapsed * 0.14;
        }
      }
      if (stageTextRef.current) {
        stageTextRef.current.textContent = stage;
        stageTextRef.current.style.opacity = String(opacity);
        stageTextRef.current.style.transform = `translate(-50%, -50%) scale(${scale})`;
      }
      letterboxRef.current?.classList.toggle("is-active", time > 0.3 && time < 18.4);
      const pipelineFlash = pipeline.update(time, fit, camera);
      if (flashRef.current) {
        const flash = smoothStep(18.3, 19.1, time) * (1 - smoothStep(19.3, 20, time));
        flashRef.current.style.opacity = String(Math.min(1, flash + pipelineFlash));
      }
      if (fadeRef.current) fadeRef.current.style.opacity = String(smoothStep(19.3, 19.8, time));
      if (endRef.current) endRef.current.style.opacity = String(smoothStep(19.4, 20, time));
      if (progressRef.current) progressRef.current.style.width = `${time / duration * 100}%`;
      frameCount += 1;
      if (frameCount % 3 === 0) {
        const image = noiseContext.createImageData(160, 90);
        for (let index = 0; index < image.data.length; index += 4) {
          const value = Math.random() * 255;
          image.data[index] = value;
          image.data[index + 1] = value;
          image.data[index + 2] = value;
          image.data[index + 3] = 255;
        }
        noiseContext.putImageData(image, 0, 0);
      }
    };

    const renderFrame = (now: number) => {
      if (finished) return;
      frame = requestAnimationFrame(renderFrame);
      const time = Math.min(duration, (now - startedAt) / 1000);
      updateIntroText(time);
      renderer.render(pipeline.scene, camera);
      if (time >= duration) finish();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") finish();
    };
    window.addEventListener("resize", resize);
    window.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    startedAt = performance.now();
    frame = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(completionTimer);
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
      finishRef.current = () => undefined;
      disposeScene(pipeline.scene);
      dotTexture.dispose();
      renderer.dispose();
    };
  }, [onComplete]);

  return (
    <section className={`nexus-intro ${leaving ? "is-leaving" : ""}`} aria-label="NEXUS RAG pipeline introduction">
      <canvas ref={canvasRef} className="nexus-intro__canvas" aria-hidden="true" />
      <div ref={letterboxRef} className="nexus-intro__letterbox">
        <i /><i />
      </div>
      <div className="nexus-intro__vignette" />
      <canvas ref={noiseRef} className="nexus-intro__grain" width={160} height={90} aria-hidden="true" />
      <div ref={captionRef} className="nexus-intro__caption" aria-live="polite" />
      <div ref={stageTextRef} className="nexus-intro__stage" aria-hidden="true" />
      <div ref={flashRef} className="nexus-intro__flash" />
      <div ref={fadeRef} className="nexus-intro__fade" />
      <div ref={endRef} className="nexus-intro__end" aria-hidden="true">
        <b>NEXUS</b><span>UPLOAD · ASK · VERIFY</span>
      </div>
      <button type="button" className="nexus-intro__skip" onClick={() => finishRef.current()}>
        Skip intro <span aria-hidden="true">›</span>
      </button>
      <div className="nexus-intro__progress" aria-hidden="true"><i ref={progressRef} /></div>
    </section>
  );
}
