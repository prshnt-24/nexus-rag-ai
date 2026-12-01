import type { HTMLAttributes } from "react";

type NexusAICoreProps = HTMLAttributes<HTMLDivElement> & {
  size?: "sm" | "md" | "lg";
  active?: boolean;
};

/** A visual status treatment only. It does not imply individual backend pipeline states. */
export function NexusAICore({
  size = "md",
  active = false,
  className = "",
  ...props
}: NexusAICoreProps) {
  return (
    <div
      {...props}
      className={`nexus-ai-core nexus-ai-core--${size}${active ? " is-active" : ""}${className ? ` ${className}` : ""}`}
      aria-hidden="true"
    >
      <span className="nexus-ai-core__halo" />
      <span className="nexus-ai-core__ring nexus-ai-core__ring--outer" />
      <span className="nexus-ai-core__ring nexus-ai-core__ring--inner" />
      <span className="nexus-ai-core__orb"><i>✦</i></span>
      <span className="nexus-ai-core__node nexus-ai-core__node--one" />
      <span className="nexus-ai-core__node nexus-ai-core__node--two" />
      <span className="nexus-ai-core__node nexus-ai-core__node--three" />
    </div>
  );
}
