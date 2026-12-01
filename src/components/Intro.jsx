import { useEffect, useRef, useState } from "react";
import "../styles/intro.css";

const captions = [[1.6, "Files"], [6.5, "Chunks"], [10.8, "Vectors"], [14.4, "Retrieval"], [19.2, "Grounded answer"]];
const features = ["Chat", "Documents", "Knowledge Base", "Research Lab", "Study Assistant", "Analytics"];
const fileTypes = ["PDF", "DOCX", "TXT", "MD", "CSV"];
const fileColors = ["#38e0ff", "#ffb347", "#8b7cff", "#ff5d73", "#34d399"];

export default function Intro({ onComplete, once = true }) {
  const canvasRef = useRef(null);
  const captionRef = useRef(null);
  const wordmarkRef = useRef(null);
  const bootRef = useRef(null);
  const endedRef = useRef(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return undefined;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const clamp = value => Math.max(0, Math.min(1, value));
    const ease = value => value < .5 ? 4 * value ** 3 : 1 - (-2 * value + 2) ** 3 / 2;
    const easeOut = value => 1 - (1 - value) ** 3;
    const random = Math.random;
    const particles = [];
    const documents = [];
    const nodes = [];
    let width = 0;
    let height = 0;
    let frame = 0;
    let captionTimer = 0;
    let finishTimer = 0;
    let captionIndex = -1;
    const started = performance.now();

    const resize = () => {
      width = canvas.width = innerWidth * dpr;
      height = canvas.height = innerHeight * dpr;
    };
    resize();
    addEventListener("resize", resize);

    const particleCount = innerWidth < 700 ? 520 : 1200;
    for (let index = 0; index < particleCount; index += 1) particles.push({ angle: random() * 6.283, radius: .12 + random() * .88, speed: .5 + random(), hue: [190, 38, 265][index % 3], depth: random() });
    for (let index = 0; index < 10; index += 1) documents.push({ label: fileTypes[index % 5], color: fileColors[index % 5], angle: index * .628 + random() * .3, delay: index * .12 });
    for (let index = 0; index < 16; index += 1) nodes.push({ angle: random() * 6.283, radius: .12 + random() * .26 });

    const finish = () => {
      if (endedRef.current) return;
      endedRef.current = true;
      setLeaving(true);
      finishTimer = setTimeout(onComplete, 840);
    };

    const render = now => {
      if (endedRef.current) return;
      const realTime = (now - started) / 1000;
      const time = realTime < 14 ? realTime / 2 : realTime < 20.2 ? 7 + (realTime - 14) * .1 : 8 + (realTime - 20.2) * .7;
      const minimum = Math.min(width, height) / 2;
      const centerX = width / 2;
      const centerY = height / 2;
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = `rgba(0,0,0,${time < .4 ? 1 : .15})`;
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";

      const vortex = time < 3.2 ? 1 - .2 * time / 3.2 : time < 5.4 ? .8 - .73 * ease((time - 3.2) / 2.2) : time < 8 ? .07 + .02 * Math.sin(time * 6) : .07 + 1.6 * easeOut(clamp((time - 8) / 1.4));
      const particleAlpha = time < 8.3 ? 1 : clamp(1 - (time - 8.3) / 1.5);

      if (realTime < 4.8) {
        const warpFade = clamp(1 - realTime / 4.8);
        ctx.lineWidth = dpr;
        for (let index = 0; index < 70; index += 1) {
          const angle = index * .0897 + index * index * .013;
          const radius = (realTime * (.4 + (index % 7) * .12) + index * .137) % 1;
          const cosine = Math.cos(angle); const sine = Math.sin(angle);
          ctx.strokeStyle = `rgba(174,220,255,${.72 * warpFade * radius})`;
          ctx.beginPath();
          ctx.moveTo(centerX + cosine * radius * minimum * 1.6, centerY + sine * radius * minimum);
          ctx.lineTo(centerX + cosine * (radius + .06 * warpFade) * minimum * 1.6, centerY + sine * (radius + .06 * warpFade) * minimum);
          ctx.stroke();
        }
      }

      particles.forEach(particle => {
        const radius = particle.radius * vortex * minimum * 1.05;
        const angle = particle.angle + time * particle.speed * (.5 + .9 / (particle.radius + .15)) * (time < 8 ? 1 : .2) + particle.radius * 5.5;
        const x = centerX + Math.cos(angle) * radius;
        const y = centerY + Math.sin(angle) * radius * .78;
        ctx.fillStyle = `hsla(${particle.hue},100%,${62 + particle.depth * 22}%,${particleAlpha * (.48 + particle.depth * .52)})`;
        ctx.fillRect(x, y, (.8 + particle.depth * 1.8) * dpr, (.8 + particle.depth * 1.8) * dpr);
      });

      if (time > 3.2 && time < 8.3) {
        const progress = easeOut(clamp((time - 3.2) / 1.4));
        const radius = minimum * .1 * progress * (1 + .07 * Math.sin(time * 9));
        const glow = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, radius * 3.6);
        glow.addColorStop(0, "rgba(255,255,255,1)"); glow.addColorStop(.15, "rgba(220,248,255,1)"); glow.addColorStop(.43, "rgba(56,224,255,.55)"); glow.addColorStop(1, "rgba(56,224,255,0)");
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(centerX, centerY, radius * 3.6, 0, 6.283); ctx.fill();
        ctx.lineWidth = 1.2 * dpr;
        for (let index = 0; index < 40; index += 1) {
          const angle = index * .157 + Math.sin(time * .7 + index) * .05;
          const length = minimum * (.2 + .35 * Math.abs(Math.sin(time * 1.3 + index * 1.7))) * progress * clamp((time - 3.6) / 1.2) * (time < 7.6 ? 1 : clamp((8.3 - time) / .7));
          ctx.strokeStyle = `hsla(${index % 2 ? 190 : 38},100%,76%,.52)`; ctx.beginPath();
          ctx.moveTo(centerX, centerY);
          ctx.quadraticCurveTo(centerX + Math.cos(angle + .25) * length * .5, centerY + Math.sin(angle + .25) * length * .4, centerX + Math.cos(angle) * length, centerY + Math.sin(angle) * length * .8);
          ctx.stroke();
        }
      }

      if (time > 5.2 && time < 8) {
        ctx.globalCompositeOperation = "source-over";
        documents.forEach(document => {
          const progress = clamp((time - 5.2 - document.delay) / 1.7); if (progress <= 0 || progress >= 1) return;
          const eased = ease(progress); const startX = centerX + Math.cos(document.angle) * minimum * 1.1; const startY = centerY + Math.sin(document.angle) * minimum * .9; const offset = Math.sin(Math.PI * eased) * minimum * .2;
          const x = startX + (centerX - startX) * eased + Math.cos(document.angle + 1.57) * offset; const y = startY + (centerY - startY) * eased + Math.sin(document.angle + 1.57) * offset; const scale = (1 - .7 * eased) * dpr;
          ctx.globalAlpha = 1 - eased * .45; ctx.fillStyle = "rgba(20,14,43,.96)"; ctx.strokeStyle = document.color; ctx.lineWidth = 2 * dpr; ctx.beginPath(); ctx.rect(x - 23 * scale, y - 29 * scale, 46 * scale, 58 * scale); ctx.fill(); ctx.stroke();
          ctx.fillStyle = document.color; ctx.font = `600 ${11 * scale}px Outfit,sans-serif`; ctx.textAlign = "center"; ctx.fillText(document.label, x, y + 4 * scale); ctx.globalAlpha = 1;
        });
        ctx.globalCompositeOperation = "lighter";
      }

      if (time > 6.3 && time < 8.3) {
        const progress = easeOut(clamp((time - 6.3) / 1.2)); const fade = time < 7.8 ? 1 : clamp((8.3 - time) / .5);
        const points = nodes.map(node => { const radius = node.radius * minimum * 2.2 * progress; return [centerX + Math.cos(node.angle + time * .15) * radius, centerY + Math.sin(node.angle + time * .15) * radius * .8]; });
        ctx.lineWidth = dpr;
        for (let source = 0; source < points.length; source += 1) for (let target = source + 1; target < points.length; target += 1) {
          const dx = points[source][0] - points[target][0]; const dy = points[source][1] - points[target][1]; const distance = Math.hypot(dx, dy);
          if (distance < minimum * .55) { ctx.strokeStyle = `rgba(120,200,255,${.4 * fade * (1 - distance / (minimum * .55))})`; ctx.beginPath(); ctx.moveTo(points[source][0], points[source][1]); ctx.lineTo(points[target][0], points[target][1]); ctx.stroke(); }
        }
        points.forEach((point, index) => { ctx.fillStyle = `rgba(255,255,255,${fade})`; ctx.beginPath(); ctx.arc(point[0], point[1], (3 + index % 3) * dpr, 0, 6.283); ctx.fill(); ctx.fillStyle = `rgba(34,211,238,${.42 * fade})`; ctx.beginPath(); ctx.arc(point[0], point[1], 11 * dpr, 0, 6.283); ctx.fill(); });
      }

      if (time > 8) {
        const burst = time - 8;
        canvas.style.transform = burst < .5 ? `translate(${(random() - .5) * 16 * (1 - burst / .5)}px, ${(random() - .5) * 16 * (1 - burst / .5)}px)` : "";
        ctx.strokeStyle = `rgba(56,224,255,${clamp(1 - burst / 1.3) * .8})`; ctx.lineWidth = (6 - 4 * clamp(burst / 1.3)) * dpr; ctx.beginPath(); ctx.arc(centerX, centerY, minimum * 2.2 * easeOut(clamp(burst / 1.3)), 0, 6.283); ctx.stroke();
        if (burst < .6) { ctx.fillStyle = `rgba(255,255,255,${.9 * (1 - burst / .6)})`; ctx.fillRect(0, 0, width, height); }
      }

      for (let index = captions.length - 1; index >= 0; index -= 1) if (realTime >= captions[index][0]) {
        if (captionIndex !== index && captionRef.current) { captionIndex = index; captionRef.current.classList.remove("on"); clearTimeout(captionTimer); captionTimer = setTimeout(() => { if (!captionRef.current) return; captionRef.current.textContent = captions[index][1]; if (captions[index][1]) captionRef.current.classList.add("on"); }, 180); }
        break;
      }
      Array.from(bootRef.current?.children || []).forEach((line, index) => line.classList.toggle("on", realTime > .4 + index * .9 && realTime < 4.6));

      if (realTime > 14 && realTime < 20.3) {
        const fade = clamp((realTime - 14) / .8) * clamp((20.3 - realTime) / .4); const ringY = centerY + minimum * .6;
        ctx.setLineDash([22 * dpr, 14 * dpr]); ctx.lineDashOffset = -realTime * 50 * dpr; ctx.lineWidth = 2 * dpr;
        for (let index = 0; index < 3; index += 1) { ctx.strokeStyle = `hsla(${190 + index * 40},100%,65%,${.55 * fade})`; ctx.beginPath(); ctx.ellipse(centerX, ringY, minimum * (.3 + .1 * index) * fade, minimum * (.07 + .025 * index) * fade, 0, 0, 6.283); ctx.stroke(); }
        ctx.setLineDash([]); const beam = ctx.createLinearGradient(0, centerY, 0, ringY); beam.addColorStop(0, `rgba(167,139,250,${.35 * fade})`); beam.addColorStop(1, "rgba(34,211,238,0)"); ctx.fillStyle = beam; ctx.fillRect(centerX - minimum * .05, centerY, minimum * .1, ringY - centerY);
        features.forEach((feature, index) => { const angle = realTime * .55 + index * 1.047; const depth = (Math.sin(angle) + 1) / 2; const x = centerX + Math.cos(angle) * minimum * .62 * fade; const y = centerY + Math.sin(angle) * minimum * .2 * fade; const scale = (.7 + .5 * depth) * dpr; const alpha = clamp((realTime - 14.8 - index * .5) / .6) * fade; ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = alpha * (.4 + .6 * depth); ctx.font = `600 ${15 * scale}px Outfit,sans-serif`; const labelWidth = ctx.measureText(feature).width + 26 * scale; ctx.fillStyle = "rgba(18,14,34,.88)"; ctx.strokeStyle = "rgba(192,132,252,.75)"; ctx.lineWidth = dpr; ctx.beginPath(); ctx.rect(x - labelWidth / 2, y - 16 * scale, labelWidth, 32 * scale); ctx.fill(); ctx.stroke(); ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(feature, x, y); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "lighter"; });
      }

      if (time > 8.2) wordmarkRef.current?.classList.add("show");
      if (time >= 11.4) return finish();
      frame = requestAnimationFrame(render);
    };

    const onKeyDown = event => { if (event.key === "Escape") finish(); };
    addEventListener("keydown", onKeyDown);
    if (reduce) finishTimer = setTimeout(finish, 300); else frame = requestAnimationFrame(render);
    return () => { cancelAnimationFrame(frame); clearTimeout(captionTimer); clearTimeout(finishTimer); removeEventListener("resize", resize); removeEventListener("keydown", onKeyDown); };
  }, [onComplete, once]);

  const skip = () => { if (endedRef.current) return; endedRef.current = true; setLeaving(true); setTimeout(onComplete, 840); };
  return <section className={`intro-overlay ${leaving ? "done" : ""}`} aria-label="NEXUS RAG AI introduction"><canvas ref={canvasRef} className="intro-canvas" /><div className="intro-wordmark" ref={wordmarkRef}><div className="intro-logo" aria-label="NEXUS RAG AI">{"NEXUS RAG AI".split("").map((letter, index) => <span key={`${letter}-${index}`} style={{ animationDelay: `${index * .09}s` }}>{letter === " " ? "\u00a0" : letter}</span>)}</div>  <p>UPLOAD · ASK · VERIFY</p></div><p ref={captionRef} className="intro-caption" /><div ref={bootRef} className="intro-boot" aria-hidden="true"><div>&gt; booting nexus-core…</div><div>&gt; loading embedding model… ok</div><div>&gt; connecting vector database… ok</div><div>&gt; RAG engine online</div></div><button className="skip-intro" type="button" onClick={skip}>Skip intro</button></section>;
}
