import React, { useEffect, useRef } from "react";
import { LucideIcon, TrendingUp } from "lucide-react";

interface StatCardProps {
  id: string;
  label: string;
  value: string | number;
  change: string;
  icon: LucideIcon;
  iconColor: string;
  iconBg: string;
}

export const StatCard: React.FC<StatCardProps> = ({
  id,
  label,
  value,
  change,
  icon: Icon,
  iconColor,
  iconBg
}) => {
  const rawValue = String(value);
  const numericValue = rawValue.match(/^([^\d-]*)(-?\d[\d,]*(?:\.\d+)?)(.*)$/);
  const target = numericValue ? Number(numericValue[2].replaceAll(",", "")) : null;
  const decimalPlaces = numericValue?.[2].split(".")[1]?.length ?? 0;
  const valueRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (target === null || !Number.isFinite(target)) {
      if (valueRef.current) valueRef.current.textContent = rawValue;
      return;
    }

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (valueRef.current) valueRef.current.textContent = rawValue;
      return;
    }

    let frame = 0;
    const startedAt = performance.now();
    const duration = 720;
    const prefix = numericValue?.[1] ?? "";
    const suffix = numericValue?.[3] ?? "";
    const format = (number: number) => {
      const fixed = number.toFixed(decimalPlaces);
      const [integer, fraction] = fixed.split(".");
      return `${prefix}${Number(integer).toLocaleString()}${fraction ? `.${fraction}` : ""}${suffix}`;
    };

    if (valueRef.current) valueRef.current.textContent = format(0);
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - progress, 4);
      if (valueRef.current) valueRef.current.textContent = format(target * eased);
      if (progress < 1) frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [rawValue, target, decimalPlaces, numericValue?.[1], numericValue?.[3]]);

  return (
    <div
      id={id}
      data-tilt
      data-reveal
      className="nexus-motion-card relative overflow-hidden rounded-2xl bg-[#060b19]/80 border border-indigo-900/30 p-4 hover:border-purple-500/40 hover:shadow-[0_8px_30px_-5px_rgba(124,58,237,0.2)] transition-all duration-300 group"
    >
      {/* Background glow accent */}
      <div className="absolute -right-6 -bottom-6 w-24 h-24 rounded-full bg-purple-600/5 blur-xl group-hover:bg-purple-600/10 transition-all duration-300" />

      <div className="flex items-start justify-between mb-3">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${iconBg} ${iconColor} border border-indigo-500/20`}>
          <Icon className="w-5 h-5" />
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 bg-emerald-950/40 border border-emerald-500/30 px-2 py-0.5 rounded-full">
          <TrendingUp className="w-3 h-3" />
          <span>{change}</span>
        </span>
      </div>

      <div>
        <p className="text-xs font-medium text-slate-400 tracking-wide mb-1">{label}</p>
        <p className="text-2xl font-extrabold text-white tracking-tight group-hover:text-transparent group-hover:bg-clip-text group-hover:bg-gradient-to-r group-hover:from-white group-hover:to-purple-200 transition-all">
          <span ref={valueRef}>{value}</span>
        </p>
      </div>
    </div>
  );
};
