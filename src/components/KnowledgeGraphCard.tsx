import React, { useState } from "react";
import { ArrowRight, Share2, Sparkles, Database, Layers } from "lucide-react";
import { KnowledgeGraphData, KnowledgeGraphNode } from "../types.ts";

interface KnowledgeGraphCardProps {
  graphData: KnowledgeGraphData;
  onOpenFullGraph: () => void;
  onSelectTopic?: (topic: string) => void;
}

export const KnowledgeGraphCard: React.FC<KnowledgeGraphCardProps> = ({
  graphData,
  onOpenFullGraph,
  onSelectTopic
}) => {
  const [selectedNode, setSelectedNode] = useState<KnowledgeGraphNode | null>(null);

  // SVG dimensions for layout
  const viewBoxWidth = 520;
  const viewBoxHeight = 340;

  return (
    <div
      id="knowledge-graph-card"
      data-tilt
      data-reveal
      className="nexus-motion-card relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#070c1e] to-[#040816] border border-indigo-900/30 p-4 hover:border-purple-500/35 transition-all duration-300 flex flex-col justify-between"
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <Share2 className="w-4 h-4 text-purple-400" />
          <h3 className="text-xs font-bold text-white tracking-wide">Knowledge Graph</h3>
        </div>
        <button
          id="view-all-knowledge-graph-button"
          onClick={onOpenFullGraph}
          className="text-[11px] text-purple-400 hover:text-purple-300 font-medium flex items-center gap-1 transition-colors"
        >
          <span>View All</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      {/* Graph Visual Area */}
      <div className="relative w-full h-64 bg-[#030612]/60 rounded-xl border border-indigo-950/60 overflow-hidden flex items-center justify-center">
        {/* Subtle grid background */}
        <div
          className="absolute inset-0 opacity-15"
          style={{
            backgroundImage:
              "radial-gradient(#818cf8 1px, transparent 1px), radial-gradient(#818cf8 1px, #030612 1px)",
            backgroundSize: "24px 24px"
          }}
        />

        <svg
          viewBox={`0 0 ${viewBoxWidth} ${viewBoxHeight}`}
          className="w-full h-full select-none"
        >
          <defs>
            {/* Glow filter */}
            <filter id="neon-glow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="3" result="coloredBlur" />
              <feMerge>
                <feMergeNode in="coloredBlur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Connecting lines */}
          {graphData.edges.map(edge => {
            const sourceNode = graphData.nodes.find(n => n.id === edge.source);
            const targetNode = graphData.nodes.find(n => n.id === edge.target);
            if (!sourceNode || !targetNode) return null;

            const isHighlighted =
              selectedNode &&
              (selectedNode.id === sourceNode.id || selectedNode.id === targetNode.id);

            return (
              <line
                key={edge.id}
                x1={sourceNode.x}
                y1={sourceNode.y}
                x2={targetNode.x}
                y2={targetNode.y}
                stroke={isHighlighted ? "#a855f7" : "rgba(99, 102, 241, 0.28)"}
                strokeWidth={isHighlighted ? "2" : "1.2"}
                strokeDasharray={edge.relation === "subfield" ? "4 4" : "none"}
                className={`nexus-graph-edge transition-all duration-300${isHighlighted ? " is-highlighted" : ""}`}
              />
            );
          })}

          {/* Nodes */}
          {graphData.nodes.map(node => {
            const isSelected = selectedNode?.id === node.id;
            const isCenter = node.id === "node-cs";

            return (
              <g
                key={node.id}
                className="nexus-graph-node cursor-pointer group"
                onClick={() => setSelectedNode(node)}
              >
                {/* Outer pulsing ring */}
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={isCenter ? 22 : 14}
                  fill={node.color}
                  fillOpacity={isSelected ? 0.35 : 0.15}
                  className="animate-pulse"
                />

                {/* Inner glowing dot */}
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={isCenter ? 12 : 7}
                  fill={node.color}
                  filter="url(#neon-glow)"
                  stroke="#ffffff"
                  strokeWidth={isSelected ? 2 : 1}
                />

                {/* Text Label */}
                <text
                  x={node.x}
                  y={node.y + (isCenter ? 26 : 18)}
                  textAnchor="middle"
                  fill={isSelected ? "#ffffff" : "#cbd5e1"}
                  fontSize={isCenter ? "11" : "9"}
                  fontWeight={isCenter ? "700" : "500"}
                  className="transition-colors select-none"
                  style={{ textShadow: "0 2px 6px rgba(0,0,0,0.9)" }}
                >
                  {node.label}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Selected Node Inspector popup */}
        {selectedNode && (
          <div
            id="graph-node-details"
            className="absolute bottom-2 left-2 right-2 p-2.5 rounded-xl bg-[#090e24]/95 border border-purple-500/40 backdrop-blur-md flex items-center justify-between text-xs animate-in fade-in slide-in-from-bottom-2 duration-150"
          >
            <div className="flex items-center gap-2">
              <div
                className="w-3 h-3 rounded-full"
                style={{ backgroundColor: selectedNode.color }}
              />
              <div>
                <p className="font-bold text-white text-[11px] leading-tight">
                  {selectedNode.label}
                </p>
                <p className="text-[10px] text-slate-400">
                  {selectedNode.documentsCount} documents • {selectedNode.chunksCount.toLocaleString()} chunks
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => {
                  if (onSelectTopic) onSelectTopic(selectedNode.label);
                  setSelectedNode(null);
                }}
                className="px-2 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[10px] font-semibold"
              >
                Query Topic
              </button>
              <button
                onClick={() => setSelectedNode(null)}
                className="px-1.5 py-1 rounded-lg text-slate-400 hover:text-white text-[10px]"
              >
                ✕
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
