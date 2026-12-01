import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";

const SCENES = [
  { title: "Pipeline", caption: "Files flow through chunking, embedding and retrieval into one answer.", stage: "Document" },
  { title: "Search by meaning", caption: "Your question lands in 3D vector space and pulls in its nearest passages.", stage: "" },
  { title: "Cited answer", caption: "The reply is written from matched lines and points to the exact page.", stage: "" },
  { title: "Knowledge graph", caption: "Documents and topics connect into a graph you can explore in 3D.", stage: "" },
];

const FLOW_STAGES = ["Document", "Parser", "Chunking", "Embedding", "Retrieval", "Context", "Model", "Answer"];
const FLOW_DESCRIPTIONS = [
  "Files are uploaded",
  "Text is parsed from each file",
  "Text is split into passages",
  "Passages become vectors",
  "Nearest passages are found",
  "Best passages become context",
  "The model writes the answer",
  "A cited answer comes back",
];
const CYCLE_SECONDS = 7;

type SceneEntry = {
  group: THREE.Group;
  update: (time: number) => void;
};

function makeLabel(text: string, color = "#c8f7ff", scale = 0.5): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.height = 72;
  const context = canvas.getContext("2d");
  let textWidth = 512;
  if (context) {
    context.font = "700 44px Manrope, Arial, sans-serif";
    textWidth = Math.ceil(context.measureText(text).width) + 40;
    canvas.width = textWidth;
    const labelContext = canvas.getContext("2d");
    if (labelContext) {
      labelContext.font = "700 44px Manrope, Arial, sans-serif";
      labelContext.textAlign = "center";
      labelContext.textBaseline = "middle";
      labelContext.fillStyle = color;
      labelContext.shadowColor = color;
      labelContext.shadowBlur = 14;
      labelContext.fillText(text, textWidth / 2, 38);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  }));
  sprite.scale.set(scale * textWidth / 72, scale, 1);
  return sprite;
}

function makeDotTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (context) {
    const gradient = context.createRadialGradient(32, 32, 1, 32, 32, 31);
    gradient.addColorStop(0, "rgba(255,255,255,1)");
    gradient.addColorStop(0.2, "rgba(255,255,255,.9)");
    gradient.addColorStop(0.55, "rgba(255,255,255,.25)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(canvas);
}

function makeRingTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (context) {
    context.strokeStyle = "#fff";
    context.lineWidth = 6;
    context.shadowColor = "#fff";
    context.shadowBlur = 10;
    context.beginPath();
    context.arc(64, 64, 52, 0, Math.PI * 2);
    context.stroke();
  }
  return new THREE.CanvasTexture(canvas);
}

function randomPoint(radius: number): THREE.Vector3 {
  const point = new THREE.Vector3(
    Math.random() * 2 - 1,
    Math.random() * 2 - 1,
    Math.random() * 2 - 1,
  );
  return point.normalize().multiplyScalar(radius * Math.cbrt(Math.random()));
}

function createSceneEntries(scene: THREE.Scene, dotTexture: THREE.Texture): SceneEntry[] {
  const entries: SceneEntry[] = [];

  // Pipeline: vector stages with a traveling retrieval stream.
  {
    const group = new THREE.Group();
    scene.add(group);
    const points = FLOW_STAGES.map((_, index) => new THREE.Vector3(
      (index - 3.5) * 2.1,
      Math.sin(index * 0.9) * 1.1,
      Math.cos(index * 0.9) * 1.2,
    ));
    const curve = new THREE.CatmullRomCurve3(points);
    const path = new THREE.BufferGeometry().setFromPoints(curve.getPoints(200));
    group.add(new THREE.Line(path, new THREE.LineBasicMaterial({
      color: 0x38e0ff,
      transparent: true,
      opacity: 0.35,
    })));

    const geometries: THREE.BufferGeometry[] = [
      new THREE.PlaneGeometry(0.9, 1.2),
      new THREE.OctahedronGeometry(0.6),
      new THREE.BoxGeometry(0.55, 0.55, 0.55),
      new THREE.IcosahedronGeometry(0.6),
      new THREE.TorusGeometry(0.5, 0.14, 10, 28),
      new THREE.CylinderGeometry(0.45, 0.45, 0.9, 16),
      new THREE.DodecahedronGeometry(0.6),
      new THREE.SphereGeometry(0.55, 18, 14),
    ];
    const colors = ["#38e0ff", "#4aa8ff", "#6a90ff", "#8b7cff", "#b080d8", "#e0905f", "#ffa040", "#ffb347"];
    const palette = [new THREE.Color(0x38e0ff), new THREE.Color(0x8b7cff), new THREE.Color(0xffb347)];
    const nodes = points.map((point, index) => {
      const node = new THREE.Group();
      node.position.copy(point);
      const material = new THREE.MeshBasicMaterial({
        color: colors[index],
        wireframe: true,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geometries[index], material);
      node.add(mesh);
      const glow = new THREE.Points(
        new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0], 3)),
        new THREE.PointsMaterial({
          color: colors[index],
          map: dotTexture,
          size: 0.9,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      node.add(glow);
      const label = makeLabel(FLOW_STAGES[index], colors[index], 0.55);
      label.position.set(0, -1.15, 0);
      node.add(label);
      group.add(node);
      return { node, mesh, glow, label };
    });

    const particleCount = 150;
    const particlePositions = new Float32Array(particleCount * 3);
    const particleColors = new Float32Array(particleCount * 3);
    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute("position", new THREE.BufferAttribute(particlePositions, 3));
    particleGeometry.setAttribute("color", new THREE.BufferAttribute(particleColors, 3));
    const particleMaterial = new THREE.PointsMaterial({
      size: 0.26,
      map: dotTexture,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    group.add(new THREE.Points(particleGeometry, particleMaterial));

    const activeRing = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeRingTexture(),
      color: 0xffffff,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    group.add(activeRing);
    const particlePoint = new THREE.Vector3();
    const particleColor = new THREE.Color();

    entries.push({
      group,
      update(time) {
        const progress = (time * 1.1) % 1;
        const activeIndex = Math.floor(time * 1.1) % points.length;
        activeRing.position.copy(points[activeIndex]);
        activeRing.scale.setScalar(0.8 + progress * 3.2);
        (activeRing.material as THREE.SpriteMaterial).opacity = 1 - progress;
        (activeRing.material as THREE.SpriteMaterial).color.set(colors[activeIndex]);

        nodes.forEach((item, index) => {
          const active = index === activeIndex;
          item.mesh.rotation.y = time * (0.6 + index * 0.08);
          item.mesh.rotation.x = time * 0.4;
          item.node.scale.setScalar(active ? 1.35 + Math.sin(time * 9) * 0.07 : 1);
          (item.glow.material as THREE.PointsMaterial).size = active ? 1.8 : 0.9;
          item.label.material.opacity = active ? 1 : 0.5;
        });

        for (let index = 0; index < particleCount; index += 1) {
          const offset = (time * 0.07 + index / particleCount) % 1;
          curve.getPoint(offset, particlePoint);
          particlePositions[index * 3] = particlePoint.x;
          particlePositions[index * 3 + 1] = particlePoint.y + Math.sin(time * 3 + index * 1.7) * 0.22;
          particlePositions[index * 3 + 2] = particlePoint.z + Math.cos(time * 2.6 + index) * 0.22;
          if (offset < 0.5) particleColor.copy(palette[0]).lerp(palette[1], offset * 2);
          else particleColor.copy(palette[1]).lerp(palette[2], offset * 2 - 1);
          particleColors[index * 3] = particleColor.r;
          particleColors[index * 3 + 1] = particleColor.g;
          particleColors[index * 3 + 2] = particleColor.b;
        }
        particleGeometry.attributes.position.needsUpdate = true;
        particleGeometry.attributes.color.needsUpdate = true;
        group.rotation.y = Math.sin(time * 0.25) * 0.2;
      },
    });
  }

  // Semantic search: move a query vector through a cloud and highlight its nearest matches.
  {
    const group = new THREE.Group();
    scene.add(group);
    const cloudPositions = new Float32Array(130 * 3);
    const cloudPoints: THREE.Vector3[] = [];
    for (let index = 0; index < 130; index += 1) {
      const point = randomPoint(4);
      cloudPoints.push(point);
      cloudPositions.set([point.x, point.y, point.z], index * 3);
    }
    const cloudGeometry = new THREE.BufferGeometry();
    cloudGeometry.setAttribute("position", new THREE.BufferAttribute(cloudPositions, 3));
    const cloudMaterial = new THREE.PointsMaterial({
      color: 0x38e0ff,
      map: dotTexture,
      size: 0.22,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    group.add(new THREE.Points(cloudGeometry, cloudMaterial));

    const queryPosition = new Float32Array(3);
    const queryGeometry = new THREE.BufferGeometry();
    queryGeometry.setAttribute("position", new THREE.BufferAttribute(queryPosition, 3));
    group.add(new THREE.Points(queryGeometry, new THREE.PointsMaterial({
      color: 0xffffff,
      map: dotTexture,
      size: 0.7,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })));
    const queryRings = [0, 1].map(() => new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeRingTexture(),
      color: 0xffffff,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })));
    group.add(...queryRings);
    const queryLabel = makeLabel("your question", "#ffffff", 0.5);
    group.add(queryLabel);

    const nearestPositions = new Float32Array(6 * 3);
    const nearestGeometry = new THREE.BufferGeometry();
    nearestGeometry.setAttribute("position", new THREE.BufferAttribute(nearestPositions, 3));
    const nearest = new THREE.Points(nearestGeometry, new THREE.PointsMaterial({
      color: 0xffb360,
      map: dotTexture,
      size: 0.55,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    group.add(nearest);

    const linkPositions = new Float32Array(6 * 6);
    const linkGeometry = new THREE.BufferGeometry();
    linkGeometry.setAttribute("position", new THREE.BufferAttribute(linkPositions, 3));
    group.add(new THREE.LineSegments(linkGeometry, new THREE.LineBasicMaterial({
      color: 0xffb347,
      transparent: true,
      opacity: 0.6,
    })));
    const query = new THREE.Vector3();
    const distances = new Float32Array(cloudPoints.length);

    entries.push({
      group,
      update(time) {
        group.rotation.y = time * 0.12;
        query.set(
          Math.cos(time * 0.7) * 3,
          Math.sin(time * 0.9) * 1.6,
          Math.sin(time * 0.7) * 3,
        );
        queryPosition[0] = query.x;
        queryPosition[1] = query.y;
        queryPosition[2] = query.z;
        queryGeometry.attributes.position.needsUpdate = true;
        queryRings.forEach((ring, index) => {
          const progress = (time * 0.7 + index * 0.5) % 1;
          ring.position.copy(query);
          ring.scale.setScalar(0.5 + progress * 3.5);
          (ring.material as THREE.SpriteMaterial).opacity = 1 - progress;
        });
        queryLabel.position.set(query.x, query.y + 0.9, query.z);

        cloudPoints.forEach((point, index) => {
          distances[index] = point.distanceToSquared(query);
        });
        for (let nearestIndex = 0; nearestIndex < 6; nearestIndex += 1) {
          let closestIndex = 0;
          for (let index = 1; index < distances.length; index += 1) {
            if (distances[index] < distances[closestIndex]) closestIndex = index;
          }
          distances[closestIndex] = Number.POSITIVE_INFINITY;
          const point = cloudPoints[closestIndex];
          const index = nearestIndex;
          const pointOffset = index * 3;
          nearestPositions[pointOffset] = point.x;
          nearestPositions[pointOffset + 1] = point.y;
          nearestPositions[pointOffset + 2] = point.z;
          const linkOffset = index * 6;
          linkPositions[linkOffset] = query.x;
          linkPositions[linkOffset + 1] = query.y;
          linkPositions[linkOffset + 2] = query.z;
          linkPositions[linkOffset + 3] = point.x;
          linkPositions[linkOffset + 4] = point.y;
          linkPositions[linkOffset + 5] = point.z;
        }
        nearestGeometry.attributes.position.needsUpdate = true;
        linkGeometry.attributes.position.needsUpdate = true;
      },
    });
  }

  // Citations: floating document pages with an animated scan beam.
  {
    const group = new THREE.Group();
    scene.add(group);
    const pages: THREE.Mesh[] = [];
    const colors = [0x38e0ff, 0xffb347, 0xff5d73, 0x34d399, 0x8b7cff];
    for (let pageIndex = 0; pageIndex < 5; pageIndex += 1) {
      const page = new THREE.Group();
      page.position.set((pageIndex - 2) * 1.5, 0, (pageIndex - 2) * -1.1);
      page.rotation.y = -0.5;
      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(3.4, 4.4),
        new THREE.MeshBasicMaterial({
          color: colors[pageIndex],
          transparent: true,
          opacity: 0.07,
          side: THREE.DoubleSide,
        }),
      );
      page.add(plane);
      const border = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.PlaneGeometry(3.4, 4.4)),
        new THREE.LineBasicMaterial({ color: colors[pageIndex], transparent: true, opacity: 0.62 }),
      );
      page.add(border);
      for (let row = 0; row < 7; row += 1) {
        const width = 1.4 + Math.random() * 1.4;
        const line = new THREE.Mesh(
          new THREE.PlaneGeometry(width, 0.08),
          new THREE.MeshBasicMaterial({ color: 0xaab4d4, transparent: true, opacity: 0.45 }),
        );
        line.position.set(-1.4 + width / 2, 1.7 - row * 0.5, 0.01);
        page.add(line);
      }
      group.add(page);
      pages.push(plane);
    }
    const scan = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 0.06),
      new THREE.MeshBasicMaterial({
        color: 0x38e0ff,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    group.add(scan);
    const citation = makeLabel("BCNF · p.3", "#ffb347", 0.55);
    group.add(citation);

    entries.push({
      group,
      update(time) {
        const scanY = Math.sin(time * 1.1) * 2.1;
        scan.position.y = scanY;
        citation.position.set(2.8, scanY + 0.35, 0.6);
        group.rotation.y = Math.sin(time * 0.3) * 0.25;
        pages.forEach((page, index) => {
          (page.material as THREE.MeshBasicMaterial).opacity = 0.07 + (Math.sin(time * 1.5 - index) > 0.7 ? 0.14 : 0);
        });
      },
    });
  }

  // Knowledge graph: a rotating web of related concepts and traveling edge particles.
  {
    const group = new THREE.Group();
    scene.add(group);
    const nodePoints: THREE.Vector3[] = [new THREE.Vector3(0, 0, 0)];
    for (let index = 0; index < 22; index += 1) nodePoints.push(randomPoint(4.2));

    const edgePositions: number[] = [];
    for (let index = 1; index < nodePoints.length; index += 1) {
      edgePositions.push(
        nodePoints[0].x, nodePoints[0].y, nodePoints[0].z,
        nodePoints[index].x, nodePoints[index].y, nodePoints[index].z,
      );
      for (let other = index + 1; other < nodePoints.length; other += 1) {
        if (nodePoints[index].distanceTo(nodePoints[other]) < 2.6) {
          edgePositions.push(
            nodePoints[index].x, nodePoints[index].y, nodePoints[index].z,
            nodePoints[other].x, nodePoints[other].y, nodePoints[other].z,
          );
        }
      }
    }
    const edgeGeometry = new THREE.BufferGeometry();
    edgeGeometry.setAttribute("position", new THREE.Float32BufferAttribute(edgePositions, 3));
    group.add(new THREE.LineSegments(edgeGeometry, new THREE.LineBasicMaterial({
      color: 0x6d7bd8,
      transparent: true,
      opacity: 0.35,
    })));

    const nodePositions = new Float32Array(nodePoints.length * 3);
    nodePoints.forEach((point, index) => nodePositions.set([point.x, point.y, point.z], index * 3));
    const nodeGeometry = new THREE.BufferGeometry();
    nodeGeometry.setAttribute("position", new THREE.BufferAttribute(nodePositions, 3));
    group.add(new THREE.Points(nodeGeometry, new THREE.PointsMaterial({
      color: 0x8b7cff,
      map: dotTexture,
      size: 0.55,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })));
    const hub = new THREE.Points(
      new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0], 3)),
      new THREE.PointsMaterial({
        color: 0xffb347,
        map: dotTexture,
        size: 1.4,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    group.add(hub);
    const travelingPositions = new Float32Array(12 * 3);
    const travelingGeometry = new THREE.BufferGeometry();
    travelingGeometry.setAttribute("position", new THREE.BufferAttribute(travelingPositions, 3));
    group.add(new THREE.Points(travelingGeometry, new THREE.PointsMaterial({
      color: 0xffffff,
      map: dotTexture,
      size: 0.42,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })));
    const graphLabel = makeLabel("Knowledge", "#ffb347", 0.5);
    graphLabel.position.set(0, 0.9, 0);
    group.add(graphLabel);

    entries.push({
      group,
      update(time) {
        group.rotation.y = time * 0.25;
        group.rotation.x = Math.sin(time * 0.3) * 0.3;
        hub.scale.setScalar(1 + Math.sin(time * 3) * 0.12);
        for (let index = 0; index < 12; index += 1) {
          const fraction = (time * 0.6 + index * 0.17) % 1;
          const point = nodePoints[1 + (index * 2) % 22];
          const offset = index * 3;
          travelingPositions[offset] = point.x * fraction;
          travelingPositions[offset + 1] = point.y * fraction;
          travelingPositions[offset + 2] = point.z * fraction;
        }
        travelingGeometry.attributes.position.needsUpdate = true;
      },
    });
  }

  entries.forEach((entry, index) => {
    entry.group.visible = index === 0;
  });
  return entries;
}

export const ReferenceDashboardPreview: React.FC = () => {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const captionStageRef = useRef<HTMLSpanElement>(null);
  const activeTabRef = useRef(0);
  const playingRef = useRef(true);
  const visibleRef = useRef(true);
  const cycleProgressRef = useRef(0);
  const [activeTab, setActiveTab] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [webglFailed, setWebglFailed] = useState(false);

  const selectScene = (index: number) => {
    const next = (index + SCENES.length) % SCENES.length;
    activeTabRef.current = next;
    cycleProgressRef.current = 0;
    setActiveTab(next);
  };

  const togglePlayback = () => {
    const next = !playingRef.current;
    playingRef.current = next;
    setPlaying(next);
  };

  useEffect(() => {
    const host = stageRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch (error) {
      console.error("Could not initialize the dashboard WebGL scene:", error);
      setWebglFailed(true);
      return;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.set(0, 2.2, 9);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const dotTexture = makeDotTexture();
    const entries = createSceneEntries(scene, dotTexture);
    let animationFrame = 0;
    let previousTime = 0;
    let time = 0;
    let mouseX = 0;
    let mouseY = 0;
    let cameraX = 0;
    let cameraY = 2.2;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let lastUpdatedTab = -1;

    const resize = () => {
      const width = Math.max(1, host.clientWidth);
      const height = Math.max(1, host.clientHeight);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.position.z = width < 500 ? 12 : 9;
      camera.updateProjectionMatrix();
      entries[0].group.scale.setScalar(Math.min(1, (width / height) / 2.1));
    };
    resize();

    const onPointerMove = (event: PointerEvent) => {
      mouseX = event.clientX / Math.max(1, window.innerWidth) - 0.5;
      mouseY = event.clientY / Math.max(1, window.innerHeight) - 0.5;
    };
    const observer = new IntersectionObserver(([entry]) => {
      visibleRef.current = entry.isIntersecting;
    }, { threshold: 0.04 });
    observer.observe(host);
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);
    window.addEventListener("pointermove", onPointerMove);

    let lastTab = activeTabRef.current;
    let lastStage = -1;
    const render = (now: number) => {
      animationFrame = window.requestAnimationFrame(render);
      const delta = previousTime ? Math.min((now - previousTime) / 1000, 0.05) : 0;
      previousTime = now;
      if (!visibleRef.current) return;

      if (playingRef.current && !reducedMotion) {
        time += delta;
        cycleProgressRef.current += delta;
        if (cycleProgressRef.current >= CYCLE_SECONDS) {
          cycleProgressRef.current = 0;
          const next = (activeTabRef.current + 1) % SCENES.length;
          activeTabRef.current = next;
          setActiveTab(next);
        }
      }

      if (lastTab !== activeTabRef.current) {
        lastTab = activeTabRef.current;
        if (lastTab === 0) lastStage = -1;
        entries.forEach((entry, index) => {
          entry.group.visible = index === lastTab;
        });
        if (captionStageRef.current) {
          captionStageRef.current.textContent = lastTab === 0
            ? `1 · ${FLOW_STAGES[0]} — ${FLOW_DESCRIPTIONS[0]}`
            : "";
          captionStageRef.current.style.opacity = SCENES[lastTab].stage ? "1" : "0";
        }
      }

      const stageIndex = Math.floor(time * 1.1) % FLOW_STAGES.length;
      if (lastStage !== stageIndex && lastTab === 0 && captionStageRef.current) {
        lastStage = stageIndex;
        captionStageRef.current.textContent = `${stageIndex + 1} · ${FLOW_STAGES[stageIndex]} — ${FLOW_DESCRIPTIONS[stageIndex]}`;
      }

      if (progressRef.current) {
        const progress = !reducedMotion ? cycleProgressRef.current / CYCLE_SECONDS * 100 : 0;
        progressRef.current.style.width = `${Math.min(100, progress)}%`;
      }

      if ((!reducedMotion && playingRef.current) || lastUpdatedTab !== activeTabRef.current) {
        entries[activeTabRef.current]?.update(time);
        lastUpdatedTab = activeTabRef.current;
      }
      cameraX += (mouseX * 3 - cameraX) * 0.05;
      cameraY += (2.2 - mouseY * 3 - cameraY) * 0.05;
      camera.position.x = cameraX;
      camera.position.y = cameraY;
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
    };
    animationFrame = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(animationFrame);
      observer.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      const disposeMaterial = (material: THREE.Material) => {
        const texture = "map" in material ? material.map : undefined;
        if (texture instanceof THREE.Texture) texture.dispose();
        material.dispose();
      };
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const material = mesh.material;
        if (Array.isArray(material)) {
          material.forEach(disposeMaterial);
        } else if (material) {
          disposeMaterial(material);
        }
      });
      dotTexture.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <section className="nexus-dashboard-v2__stage-card nexus-motion-card" data-reveal data-tilt>
      <div className="nexus-dashboard-v2__stage-head">
        <div className="nexus-dashboard-v2__stage-tabs" role="tablist" aria-label="RAG pipeline animation">
          {SCENES.map((item, index) => (
            <button
              key={item.title}
              type="button"
              role="tab"
              aria-selected={activeTab === index}
              className={`nexus-dashboard-v2__stage-tab${activeTab === index ? " is-active" : ""}`}
              onClick={() => selectScene(index)}
            >
              {item.title}
            </button>
          ))}
        </div>
      </div>
      <div className="nexus-dashboard-v2__stage" ref={stageRef}>
        <canvas ref={canvasRef} aria-hidden="true" />
        <div className="nexus-dashboard-v2__stage-vignette" />
        <div className="nexus-dashboard-v2__stage-tag"><i />LIVE · 3D</div>
        {activeTab === 0 && (
          <div className="nexus-dashboard-v2__stage-node-label">
            <span ref={captionStageRef}>1 · Document — Files are uploaded</span>
          </div>
        )}
        {webglFailed && (
          <div className="nexus-dashboard-v2__stage-fallback">
            <span className="nexus-dashboard-v2__fallback-orb" />
            <strong>RAG pipeline</strong>
            <span>Upload · Retrieve · Ground · Cite</span>
          </div>
        )}
        <div className="nexus-dashboard-v2__stage-controls">
          <button
            type="button"
            className="nexus-dashboard-v2__play"
            onClick={togglePlayback}
            aria-label={playing ? "Pause animation" : "Play animation"}
          >
            {playing ? "Ⅱ" : "▶"}
          </button>
          <div className="nexus-dashboard-v2__stage-progress">
            <div ref={progressRef} />
          </div>
        </div>
      </div>
      <div className="nexus-dashboard-v2__stage-caption">
        <strong>{SCENES[activeTab].title}</strong>
        <span>{SCENES[activeTab].caption}</span>
      </div>
    </section>
  );
};
