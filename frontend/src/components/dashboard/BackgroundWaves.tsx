/**
 * Decorative SVG wave layers for the dashboard background.
 * Soft mint/aqua colors, multiple overlapping curves, subtle animation.
 */
export function BackgroundWaves() {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      aria-hidden
    >
      {/* Top-left ambient blob */}
      <svg
        viewBox="0 0 600 400"
        style={{
          position: "absolute",
          top: "-80px",
          left: "-60px",
          width: "520px",
          opacity: 0.55,
        }}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <radialGradient id="blobTL" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#a7f3d0" stopOpacity="0.60" />
            <stop offset="100%" stopColor="#6ee7b7" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx="220" cy="160" rx="220" ry="160" fill="url(#blobTL)" />
      </svg>

      {/* Bottom-right ambient blob */}
      <svg
        viewBox="0 0 500 380"
        style={{
          position: "absolute",
          bottom: "-80px",
          right: "-60px",
          width: "480px",
          opacity: 0.45,
        }}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <radialGradient id="blobBR" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#bae6fd" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#7dd3fc" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx="240" cy="200" rx="240" ry="200" fill="url(#blobBR)" />
      </svg>

      {/* Bottom wave strip */}
      <svg
        viewBox="0 0 1440 220"
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          width: "100%",
          minWidth: "900px",
          opacity: 0.35,
        }}
        preserveAspectRatio="none"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="waveFill1" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#a7f3d0" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#6ee7b7" stopOpacity="0.1" />
          </linearGradient>
          <linearGradient id="waveFill2" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#bae6fd" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#93c5fd" stopOpacity="0.05" />
          </linearGradient>
        </defs>
        {/* Back wave */}
        <path
          d="M0 120 C200 60 400 180 600 100 C800 20 1000 140 1200 80 C1320 50 1380 90 1440 70 L1440 220 L0 220 Z"
          fill="url(#waveFill2)"
        />
        {/* Front wave */}
        <path
          d="M0 155 C180 100 360 190 540 140 C720 90 900 170 1080 120 C1260 70 1360 130 1440 100 L1440 220 L0 220 Z"
          fill="url(#waveFill1)"
        />
      </svg>
    </div>
  );
}
