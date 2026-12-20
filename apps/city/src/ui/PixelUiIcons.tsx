import type { CSSProperties } from "react";

export function PixelCoffeeIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      width="19"
      height="17"
      viewBox="0 0 16 14"
      fill="none"
      shapeRendering="crispEdges"
      className={className}
      aria-hidden="true"
    >
      {/* Rising animated pixel steam */}
      <g className="emote-steam-1">
        <rect x="4" y="1" width="1" height="1" fill="#e2e8f0" />
        <rect x="5" y="2" width="1" height="1" fill="#cbd5e1" />
        <rect x="4" y="3" width="1" height="1" fill="#94a3b8" />
      </g>
      <g className="emote-steam-2">
        <rect x="8" y="0" width="1" height="1" fill="#f8fafc" />
        <rect x="7" y="1" width="1" height="1" fill="#cbd5e1" />
        <rect x="8" y="2" width="1" height="1" fill="#94a3b8" />
      </g>

      {/* Dark 1px pixel outline */}
      <rect x="2" y="4" width="9" height="1" fill="#050811" />
      <rect x="1" y="5" width="1" height="6" fill="#050811" />
      <rect x="11" y="5" width="1" height="6" fill="#050811" />
      <rect x="2" y="11" width="1" height="1" fill="#050811" />
      <rect x="10" y="11" width="1" height="1" fill="#050811" />
      <rect x="3" y="12" width="7" height="1" fill="#050811" />
      {/* Handle outline */}
      <rect x="12" y="6" width="2" height="1" fill="#050811" />
      <rect x="14" y="7" width="1" height="2" fill="#050811" />
      <rect x="12" y="9" width="2" height="1" fill="#050811" />

      {/* Handle fill */}
      <rect x="12" y="7" width="2" height="2" fill="#cbd5e1" />
      <rect x="12" y="7" width="1" height="1" fill="#f8fafc" />

      {/* Coffee surface */}
      <rect x="2" y="5" width="9" height="1" fill="#f1f5f9" />
      <rect x="3" y="5" width="7" height="1" fill="#92400e" />
      <rect x="4" y="5" width="3" height="1" fill="#d97706" />

      {/* Ceramic mug body shading */}
      <rect x="2" y="6" width="9" height="1" fill="#f8fafc" />
      <rect x="2" y="7" width="7" height="3" fill="#e2e8f0" />
      <rect x="9" y="7" width="2" height="4" fill="#94a3b8" />
      <rect x="2" y="10" width="7" height="1" fill="#cbd5e1" />
      <rect x="3" y="11" width="7" height="1" fill="#64748b" />
      {/* Highlight pixel */}
      <rect x="3" y="7" width="1" height="3" fill="#ffffff" />
    </svg>
  );
}

export function PixelZzzIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      width="22"
      height="15"
      viewBox="0 0 22 15"
      fill="none"
      shapeRendering="crispEdges"
      className={className}
      aria-hidden="true"
    >
      {/* Small bottom-left 'z' */}
      <g className="emote-z-1">
        <rect x="2" y="10" width="4" height="4" fill="#050811" opacity="0.7" />
        <rect x="1" y="9" width="4" height="1" fill="#a5b4fc" />
        <rect x="3" y="10" width="1" height="1" fill="#818cf8" />
        <rect x="2" y="11" width="1" height="1" fill="#818cf8" />
        <rect x="1" y="12" width="4" height="1" fill="#a5b4fc" />
      </g>

      {/* Medium middle 'z' */}
      <g className="emote-z-2">
        <rect x="8" y="7" width="5" height="5" fill="#050811" opacity="0.75" />
        <rect x="7" y="6" width="5" height="1" fill="#c7d2fe" />
        <rect x="10" y="7" width="1" height="1" fill="#a5b4fc" />
        <rect x="9" y="8" width="1" height="1" fill="#a5b4fc" />
        <rect x="8" y="9" width="1" height="1" fill="#a5b4fc" />
        <rect x="7" y="10" width="5" height="1" fill="#c7d2fe" />
      </g>

      {/* Large top-right 'Z' */}
      <g className="emote-z-3">
        <rect x="15" y="4" width="6" height="6" fill="#050811" opacity="0.85" />
        <rect x="14" y="3" width="6" height="1" fill="#eef2ff" />
        <rect x="18" y="4" width="1" height="1" fill="#c7d2fe" />
        <rect x="17" y="5" width="1" height="1" fill="#c7d2fe" />
        <rect x="16" y="6" width="1" height="1" fill="#c7d2fe" />
        <rect x="15" y="7" width="1" height="1" fill="#c7d2fe" />
        <rect x="14" y="8" width="6" height="1" fill="#eef2ff" />
      </g>
    </svg>
  );
}

export function PixelBulbIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="none"
      shapeRendering="crispEdges"
      className={className}
      aria-hidden="true"
    >
      {/* Radiating pixel sparks */}
      <rect x="6" y="0" width="2" height="1" fill="#fef08a" />
      <rect x="1" y="2" width="1" height="1" fill="#fde047" />
      <rect x="12" y="2" width="1" height="1" fill="#fde047" />
      <rect x="0" y="5" width="1" height="1" fill="#facc15" />
      <rect x="13" y="5" width="1" height="1" fill="#facc15" />

      {/* Outline */}
      <rect x="5" y="2" width="4" height="1" fill="#050811" />
      <rect x="3" y="3" width="2" height="1" fill="#050811" />
      <rect x="9" y="3" width="2" height="1" fill="#050811" />
      <rect x="2" y="4" width="1" height="4" fill="#050811" />
      <rect x="11" y="4" width="1" height="4" fill="#050811" />
      <rect x="3" y="8" width="2" height="1" fill="#050811" />
      <rect x="9" y="8" width="2" height="1" fill="#050811" />
      <rect x="4" y="9" width="1" height="4" fill="#050811" />
      <rect x="9" y="9" width="1" height="4" fill="#050811" />
      <rect x="5" y="13" width="4" height="1" fill="#050811" />

      {/* Bulb glass */}
      <rect x="5" y="3" width="4" height="1" fill="#fef08a" />
      <rect x="3" y="4" width="8" height="4" fill="#facc15" />
      <rect x="4" y="4" width="2" height="2" fill="#ffffff" />
      <rect x="6" y="4" width="2" height="1" fill="#fef9c3" />
      <rect x="8" y="6" width="3" height="2" fill="#eab308" />
      <rect x="5" y="8" width="4" height="1" fill="#eab308" />

      {/* Filament & base */}
      <rect x="6" y="6" width="2" height="2" fill="#fef9c3" />
      <rect x="5" y="9" width="4" height="1" fill="#cbd5e1" />
      <rect x="5" y="10" width="4" height="1" fill="#94a3b8" />
      <rect x="5" y="11" width="4" height="1" fill="#cbd5e1" />
      <rect x="6" y="12" width="2" height="1" fill="#64748b" />
    </svg>
  );
}

export function PixelThinkDots() {
  return (
    <svg
      width="17"
      height="7"
      viewBox="0 0 17 7"
      fill="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <g className="emote-dot-1">
        <rect x="1" y="2" width="4" height="4" fill="#050811" />
        <rect x="1" y="2" width="3" height="3" fill="#22d3ee" />
        <rect x="1" y="2" width="1" height="1" fill="#cffafe" />
        <rect x="3" y="4" width="1" height="1" fill="#0891b2" />
      </g>
      <g className="emote-dot-2">
        <rect x="6" y="2" width="4" height="4" fill="#050811" />
        <rect x="6" y="2" width="3" height="3" fill="#22d3ee" />
        <rect x="6" y="2" width="1" height="1" fill="#cffafe" />
        <rect x="8" y="4" width="1" height="1" fill="#0891b2" />
      </g>
      <g className="emote-dot-3">
        <rect x="11" y="2" width="4" height="4" fill="#050811" />
        <rect x="11" y="2" width="3" height="3" fill="#22d3ee" />
        <rect x="11" y="2" width="1" height="1" fill="#cffafe" />
        <rect x="13" y="4" width="1" height="1" fill="#0891b2" />
      </g>
    </svg>
  );
}

export function PixelSweatIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      width="11"
      height="14"
      viewBox="0 0 11 14"
      fill="none"
      shapeRendering="crispEdges"
      className={className}
      aria-hidden="true"
    >
      {/* Outline */}
      <rect x="5" y="1" width="1" height="1" fill="#050811" />
      <rect x="4" y="2" width="1" height="2" fill="#050811" />
      <rect x="6" y="2" width="1" height="2" fill="#050811" />
      <rect x="3" y="4" width="1" height="2" fill="#050811" />
      <rect x="7" y="4" width="1" height="2" fill="#050811" />
      <rect x="2" y="6" width="1" height="4" fill="#050811" />
      <rect x="8" y="6" width="1" height="4" fill="#050811" />
      <rect x="3" y="10" width="1" height="1" fill="#050811" />
      <rect x="7" y="10" width="1" height="1" fill="#050811" />
      <rect x="4" y="11" width="3" height="1" fill="#050811" />

      {/* Droplet body */}
      <rect x="5" y="2" width="1" height="2" fill="#7dd3fc" />
      <rect x="4" y="4" width="3" height="2" fill="#38bdf8" />
      <rect x="3" y="6" width="5" height="4" fill="#38bdf8" />
      <rect x="4" y="10" width="3" height="1" fill="#0284c7" />
      <rect x="6" y="7" width="2" height="3" fill="#0284c7" />
      {/* Specular gleam */}
      <rect x="4" y="7" width="1" height="2" fill="#e0f2fe" />
      <rect x="4" y="6" width="1" height="1" fill="#bae6fd" />
    </svg>
  );
}

export function PixelMoonIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      shapeRendering="crispEdges"
      className={className}
      aria-hidden="true"
    >
      {/* Twinkling stars */}
      <rect x="12" y="3" width="1" height="3" fill="#e0f2fe" />
      <rect x="11" y="4" width="3" height="1" fill="#38bdf8" />
      <rect x="12" y="4" width="1" height="1" fill="#ffffff" />
      <rect x="13" y="9" width="1" height="1" fill="#bae6fd" />

      {/* Moon outline */}
      <rect x="5" y="2" width="4" height="1" fill="#050811" />
      <rect x="3" y="3" width="2" height="1" fill="#050811" />
      <rect x="2" y="4" width="1" height="2" fill="#050811" />
      <rect x="1" y="6" width="1" height="4" fill="#050811" />
      <rect x="2" y="10" width="1" height="2" fill="#050811" />
      <rect x="3" y="12" width="2" height="1" fill="#050811" />
      <rect x="5" y="13" width="5" height="1" fill="#050811" />
      <rect x="10" y="12" width="2" height="1" fill="#050811" />

      {/* Crescent fill */}
      <rect x="5" y="3" width="3" height="1" fill="#fef08a" />
      <rect x="3" y="4" width="4" height="2" fill="#fde047" />
      <rect x="2" y="6" width="4" height="4" fill="#fbbf24" />
      <rect x="3" y="7" width="1" height="2" fill="#fef08a" />
      <rect x="3" y="10" width="5" height="2" fill="#f59e0b" />
      <rect x="5" y="12" width="5" height="1" fill="#d97706" />
      <rect x="8" y="11" width="3" height="1" fill="#fbbf24" />
    </svg>
  );
}

export function PixelGemIcon({
  color = "#f472b6",
  highlight = "#fbcfe8",
  shade = "#be185d",
}: {
  color?: string;
  highlight?: string;
  shade?: string;
}) {
  return (
    <svg
      width="9"
      height="9"
      viewBox="0 0 9 9"
      fill="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect x="4" y="0" width="1" height="1" fill="#050811" />
      <rect x="3" y="1" width="1" height="1" fill="#050811" />
      <rect x="5" y="1" width="1" height="1" fill="#050811" />
      <rect x="2" y="2" width="1" height="1" fill="#050811" />
      <rect x="6" y="2" width="1" height="1" fill="#050811" />
      <rect x="1" y="3" width="1" height="3" fill="#050811" />
      <rect x="7" y="3" width="1" height="3" fill="#050811" />
      <rect x="2" y="6" width="1" height="1" fill="#050811" />
      <rect x="6" y="6" width="1" height="1" fill="#050811" />
      <rect x="3" y="7" width="1" height="1" fill="#050811" />
      <rect x="5" y="7" width="1" height="1" fill="#050811" />
      <rect x="4" y="8" width="1" height="1" fill="#050811" />

      <rect x="4" y="1" width="1" height="1" fill={highlight} />
      <rect x="3" y="2" width="3" height="1" fill={highlight} />
      <rect x="2" y="3" width="5" height="3" fill={color} />
      <rect x="3" y="3" width="1" height="1" fill="#ffffff" />
      <rect x="5" y="4" width="2" height="2" fill={shade} />
      <rect x="3" y="6" width="3" height="1" fill={shade} />
      <rect x="4" y="7" width="1" height="1" fill={shade} />
    </svg>
  );
}

export function PixelChatPipIcon({ color = "#38bdf8" }: { color?: string }) {
  return (
    <svg
      width="9"
      height="11"
      viewBox="0 0 7 9"
      fill="none"
      shapeRendering="crispEdges"
      style={{ flexShrink: 0 }}
      aria-hidden="true"
    >
      {/* 1px drop shadow */}
      <rect x="2" y="2" width="1" height="6" fill="#050811" />
      <rect x="3" y="3" width="1" height="4" fill="#050811" />
      <rect x="4" y="4" width="1" height="2" fill="#050811" />
      {/* Pixel arrow / RPG dialogue pip */}
      <rect x="1" y="1" width="1" height="6" fill={color} />
      <rect x="2" y="2" width="1" height="4" fill={color} />
      <rect x="3" y="3" width="1" height="2" fill={color} />
      <rect x="1" y="2" width="1" height="1" fill="#ffffff" opacity="0.6" />
    </svg>
  );
}

export function PixelExclaimIcon({
  color = "#020617",
  shadow = "rgba(255,255,255,0.25)",
}: {
  color?: string;
  shadow?: string;
}) {
  return (
    <svg
      width="6"
      height="11"
      viewBox="0 0 6 11"
      fill="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="3" height="5" fill={shadow} />
      <rect x="2" y="9" width="3" height="2" fill={shadow} />
      <rect x="1" y="1" width="3" height="3" fill={color} />
      <rect x="2" y="4" width="2" height="2" fill={color} />
      <rect x="2" y="8" width="2" height="2" fill={color} />
    </svg>
  );
}

export function PixelBubbleTail({
  borderColor = "#38bdf8",
  fillColor = "#090f1e",
  style,
}: {
  borderColor?: string;
  fillColor?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      width="12"
      height="7"
      viewBox="0 0 10 6"
      fill="none"
      shapeRendering="crispEdges"
      style={{
        position: "absolute",
        top: "100%",
        left: "50%",
        transform: "translateX(-50%)",
        pointerEvents: "none",
        display: "block",
        ...style,
      }}
      aria-hidden="true"
    >
      {/* Inner fill covering top border seam */}
      <rect x="2" y="0" width="6" height="1" fill={fillColor} />
      <rect x="3" y="1" width="4" height="1" fill={fillColor} />
      <rect x="4" y="2" width="2" height="1" fill={fillColor} />

      {/* Colored border */}
      <rect x="1" y="0" width="1" height="1" fill={borderColor} />
      <rect x="8" y="0" width="1" height="1" fill={borderColor} />
      <rect x="2" y="1" width="1" height="1" fill={borderColor} />
      <rect x="7" y="1" width="1" height="1" fill={borderColor} />
      <rect x="3" y="2" width="1" height="1" fill={borderColor} />
      <rect x="6" y="2" width="1" height="1" fill={borderColor} />
      <rect x="4" y="3" width="2" height="1" fill={borderColor} />

      {/* Dark ink outer contour */}
      <rect x="0" y="0" width="1" height="1" fill="#050811" />
      <rect x="9" y="0" width="1" height="1" fill="#050811" />
      <rect x="1" y="1" width="1" height="1" fill="#050811" />
      <rect x="8" y="1" width="1" height="1" fill="#050811" />
      <rect x="2" y="2" width="1" height="1" fill="#050811" />
      <rect x="7" y="2" width="1" height="1" fill="#050811" />
      <rect x="3" y="3" width="1" height="1" fill="#050811" />
      <rect x="6" y="3" width="1" height="1" fill="#050811" />
      <rect x="4" y="4" width="2" height="1" fill="#050811" />
    </svg>
  );
}
