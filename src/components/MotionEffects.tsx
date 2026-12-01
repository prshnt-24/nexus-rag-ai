import { useEffect, useRef } from "react";

interface ClickParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

const ambientParticles = Array.from({ length: 40 }, (_, index) => ({
  left: `${(index * 43 + 9) % 100}%`,
  top: `${(index * 67 + 14) % 100}%`,
  animationDelay: `${-((index * 11) % 70) / 10}s`,
  animationDuration: `${9 + (index % 7)}s`,
}));

export function MotionEffects() {
  const cursorRef = useRef<HTMLDivElement>(null);
  const cursorDotRef = useRef<HTMLDivElement>(null);
  const sweepRef = useRef<HTMLDivElement>(null);
  const clickBurstRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reducedMotion.matches) return;

    const sweep = sweepRef.current;
    const clickCanvas = clickBurstRef.current;
    const clickContext = clickCanvas?.getContext("2d");
    const clickParticles: ClickParticle[] = [];
    let frame = 0;
    let clickFrame = 0;
    let pointerX = -100;
    let pointerY = -100;
    let activeCard: HTMLElement | null = null;
    let activeView: HTMLElement | null = null;
    let activeTarget: HTMLElement | null = null;

    const resizeClickCanvas = () => {
      if (!clickCanvas || !clickContext) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      clickCanvas.width = Math.round(window.innerWidth * ratio);
      clickCanvas.height = Math.round(window.innerHeight * ratio);
      clickContext.setTransform(ratio, 0, 0, ratio, 0, 0);
    };

    const animateClickParticles = () => {
      if (!clickCanvas || !clickContext) return;
      clickContext.clearRect(0, 0, window.innerWidth, window.innerHeight);
      clickContext.globalCompositeOperation = "lighter";
      for (let index = clickParticles.length - 1; index >= 0; index -= 1) {
        const particle = clickParticles[index];
        particle.x += particle.vx;
        particle.y += particle.vy;
        particle.vy += 0.12;
        particle.vx *= 0.98;
        particle.life -= 0.022;
        if (particle.life <= 0) {
          clickParticles.splice(index, 1);
          continue;
        }
        clickContext.globalAlpha = particle.life;
        clickContext.fillStyle = particle.color;
        clickContext.shadowColor = particle.color;
        clickContext.shadowBlur = 12;
        clickContext.beginPath();
        clickContext.arc(particle.x, particle.y, 1.5 + particle.life * 2.5, 0, Math.PI * 2);
        clickContext.fill();
      }
      clickContext.globalAlpha = 1;
      clickContext.globalCompositeOperation = "source-over";
      if (clickParticles.length) clickFrame = window.requestAnimationFrame(animateClickParticles);
      else {
        clickFrame = 0;
        clickContext.clearRect(0, 0, window.innerWidth, window.innerHeight);
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (!clickContext || document.querySelector(".nexus-intro:not(.is-leaving)")) return;
      for (let index = 0; index < 22; index += 1) {
        const angle = Math.random() * Math.PI * 2;
        const velocity = 2 + Math.random() * 5;
        clickParticles.push({
          x: event.clientX,
          y: event.clientY,
          vx: Math.cos(angle) * velocity,
          vy: Math.sin(angle) * velocity - 2,
          life: 1,
          color: index % 4 ? "#38e0ff" : "#ffb347",
        });
      }
      if (!clickFrame) clickFrame = window.requestAnimationFrame(animateClickParticles);
    };

    const onTabClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest("#nexus-navbar .nexus-ref-tabs button") || !sweep) return;
      sweep.classList.remove("is-running");
      void sweep.offsetWidth;
      sweep.classList.add("is-running");
    };
    const onSweepAnimationEnd = (event: AnimationEvent) => {
      if (event.target === sweep) sweep?.classList.remove("is-running");
    };

    const onPointerMove = (event: PointerEvent) => {
      pointerX = event.clientX;
      pointerY = event.clientY;
      if (frame) return;

      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const cursor = cursorRef.current;
        const dot = cursorDotRef.current;
        cursor?.style.setProperty("transform", `translate3d(${pointerX}px, ${pointerY}px, 0)`);
        dot?.style.setProperty("transform", `translate3d(${pointerX}px, ${pointerY}px, 0)`);

        const target = document.elementFromPoint(pointerX, pointerY);
        const view = target?.closest<HTMLElement>(".nexus-route-content > [id$='view']") ?? null;
        if (view !== activeView) {
          activeView?.style.removeProperty("--view-light-x");
          activeView?.style.removeProperty("--view-light-y");
          activeView = view;
        }
        if (activeView) {
          const viewBounds = activeView.getBoundingClientRect();
          if (viewBounds.width && viewBounds.height) {
            const lightX = Math.max(0, Math.min(100, ((pointerX - viewBounds.left) / viewBounds.width) * 100));
            const lightY = Math.max(0, Math.min(100, ((pointerY - viewBounds.top) / viewBounds.height) * 100));
            activeView.style.setProperty("--view-light-x", `${lightX}%`);
            activeView.style.setProperty("--view-light-y", `${lightY}%`);
          }
        }

        const nextTarget = target?.closest<HTMLElement>("a, button, input, textarea, select, [role='button']") ?? null;
        if (nextTarget !== activeTarget) {
          activeTarget?.classList.remove("nexus-cursor-hover");
          if (activeTarget) activeTarget.style.removeProperty("translate");
          nextTarget?.classList.add("nexus-cursor-hover");
          activeTarget = nextTarget;
        }

        if (activeTarget && activeView?.id !== "nexus-dashboard-view" &&
          (activeTarget instanceof HTMLButtonElement || activeTarget instanceof HTMLAnchorElement)) {
          const targetBounds = activeTarget.getBoundingClientRect();
          const magnetX = Math.max(-2, Math.min(2, (pointerX - targetBounds.left - targetBounds.width / 2) * 0.035));
          const magnetY = Math.max(-2, Math.min(2, (pointerY - targetBounds.top - targetBounds.height / 2) * 0.035));
          activeTarget.style.setProperty("translate", `${magnetX}px ${magnetY}px`);
        } else {
          activeTarget?.style.removeProperty("translate");
        }

        const card = target?.closest<HTMLElement>("[data-tilt]") ?? null;
        if (card !== activeCard) {
          activeCard?.classList.remove("nexus-tilt-active");
          activeCard?.style.removeProperty("--tilt-x");
          activeCard?.style.removeProperty("--tilt-y");
          activeCard?.style.removeProperty("--pointer-x");
          activeCard?.style.removeProperty("--pointer-y");
          activeCard = card;
          activeCard?.classList.add("nexus-tilt-active");
        }

        if (activeCard) {
          const bounds = activeCard.getBoundingClientRect();
          const x = (pointerX - bounds.left) / bounds.width;
          const y = (pointerY - bounds.top) / bounds.height;
          const tilt = activeView?.id === "nexus-dashboard-view" ? 7 : 5;
          activeCard.style.setProperty("--tilt-x", `${(x - 0.5) * tilt}deg`);
          activeCard.style.setProperty("--tilt-y", `${(0.5 - y) * tilt}deg`);
          activeCard.style.setProperty("--pointer-x", `${x * 100}%`);
          activeCard.style.setProperty("--pointer-y", `${y * 100}%`);
        }
      });
    };

    const clearTilt = () => {
      activeCard?.classList.remove("nexus-tilt-active");
      activeCard?.style.removeProperty("--tilt-x");
      activeCard?.style.removeProperty("--tilt-y");
      activeCard = null;
      activeView?.style.removeProperty("--view-light-x");
      activeView?.style.removeProperty("--view-light-y");
      activeView = null;
      activeTarget?.classList.remove("nexus-cursor-hover");
      activeTarget?.style.removeProperty("translate");
      activeTarget = null;
    };

    if (finePointer.matches) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      window.addEventListener("blur", clearTilt);
    }
    resizeClickCanvas();
    window.addEventListener("resize", resizeClickCanvas);
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    document.addEventListener("click", onTabClick);
    sweep?.addEventListener("animationend", onSweepAnimationEnd);
    const createRevealObserver = (threshold: number, rootMargin?: string) => {
      let observer: IntersectionObserver;
      observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          if (entry.target instanceof HTMLElement && entry.target.closest("#nexus-dashboard-view")) {
            const revealIndex = Array.from(document.querySelectorAll("#nexus-dashboard-view .rv")).indexOf(entry.target);
            if (revealIndex >= 0) entry.target.style.transitionDelay = `${Math.min(revealIndex % 4, 3) * 80}ms`;
          }
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      }, { threshold, rootMargin });
      return observer;
    };
    const observer = createRevealObserver(0.12, "0px 0px -24px 0px");
    const dashboardObserver = createRevealObserver(0.15);

    const observeMotionNodes = (root: ParentNode) => {
      const observe = (node: Element) => {
        const revealObserver = node.closest("#nexus-dashboard-view") ? dashboardObserver : observer;
        revealObserver.observe(node);
      };
      if (root instanceof Element && root.matches("[data-reveal]")) observe(root);
      root.querySelectorAll?.("[data-reveal]").forEach(observe);
    };

    observeMotionNodes(document);
    const mutationObserver = new MutationObserver(records => {
      records.forEach(record => record.addedNodes.forEach(node => {
        if (node instanceof Element) observeMotionNodes(node);
      }));
    });
    mutationObserver.observe(document.body, { childList: true, subtree: true });

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("blur", clearTilt);
      window.removeEventListener("resize", resizeClickCanvas);
      window.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("click", onTabClick);
      sweep?.removeEventListener("animationend", onSweepAnimationEnd);
      if (frame) window.cancelAnimationFrame(frame);
      if (clickFrame) window.cancelAnimationFrame(clickFrame);
      clickParticles.length = 0;
      if (clickCanvas && clickContext) clickContext.clearRect(0, 0, window.innerWidth, window.innerHeight);
      sweep?.classList.remove("is-running");
      observer.disconnect();
      dashboardObserver.disconnect();
      mutationObserver.disconnect();
      clearTilt();
    };
  }, []);

  return (
    <>
      <div className="nexus-ambient" aria-hidden="true">
        <div className="nexus-ambient__grid" />
        <div className="nexus-ambient__glow nexus-ambient__glow--violet" />
        <div className="nexus-ambient__glow nexus-ambient__glow--cyan" />
        <div className="nexus-ambient__glow nexus-ambient__glow--blue" />
        <div className="nexus-ambient__beam nexus-ambient__beam--one" />
        <div className="nexus-ambient__beam nexus-ambient__beam--two" />
        <div className="nexus-ambient__data-streams">
          <i className="nexus-ambient__data-stream nexus-ambient__data-stream--one" />
          <i className="nexus-ambient__data-stream nexus-ambient__data-stream--two" />
          <i className="nexus-ambient__data-stream nexus-ambient__data-stream--three" />
        </div>
        <div className="nexus-ambient__particles">
          {ambientParticles.map((style, index) => <span key={index} style={style} />)}
        </div>
        <div className="nexus-ambient__horizon" />
      </div>
      <div ref={cursorRef} className="nexus-cursor" aria-hidden="true" />
      <div ref={cursorDotRef} className="nexus-cursor__dot" aria-hidden="true" />
      <div ref={sweepRef} className="nexus-ref-sweep" aria-hidden="true" />
      <canvas ref={clickBurstRef} className="nexus-ref-click-burst" aria-hidden="true" />
    </>
  );
}
