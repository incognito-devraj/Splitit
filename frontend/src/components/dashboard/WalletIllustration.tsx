import { motion } from "framer-motion";

/**
 * Premium teal 3D wallet SVG illustration.
 * Matches the reference screenshot — a rounded wallet body with flap,
 * floating gold rupee coins and sparkles.
 */
export function WalletIllustration({ size = 140 }: { size?: number }) {
  return (
    <motion.div
      style={{ width: size, height: size, position: "relative", flexShrink: 0 }}
    >
      <svg
        viewBox="0 0 140 140"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{ width: "100%", height: "100%", overflow: "visible" }}
      >
        <defs>
          {/* Wallet body gradient — teal to cyan */}
          <linearGradient id="wBody" x1="10" y1="50" x2="120" y2="130" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#18e0ae" />
            <stop offset="55%" stopColor="#0cc8d4" />
            <stop offset="100%" stopColor="#0ea5c0" />
          </linearGradient>
          {/* Wallet flap gradient — slightly lighter */}
          <linearGradient id="wFlap" x1="10" y1="30" x2="120" y2="90" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2ef5be" />
            <stop offset="100%" stopColor="#12cfe0" />
          </linearGradient>
          <linearGradient id="leaf" x1="0" y1="0" x2="1" y2="1" gradientUnits="objectBoundingBox">
            <stop offset="0%" stopColor="#5af0a5" />
            <stop offset="100%" stopColor="#079b78" />
          </linearGradient>
          {/* Coin gradient — gold */}
          <linearGradient id="coin1" x1="0" y1="0" x2="1" y2="1" gradientUnits="objectBoundingBox">
            <stop offset="0%" stopColor="#ffd966" />
            <stop offset="100%" stopColor="#f5a623" />
          </linearGradient>
          <linearGradient id="coin2" x1="0" y1="0" x2="1" y2="1" gradientUnits="objectBoundingBox">
            <stop offset="0%" stopColor="#ffe59e" />
            <stop offset="100%" stopColor="#f5c842" />
          </linearGradient>
          {/* Drop shadow filter */}
          <filter id="walletShadow" x="-20%" y="-10%" width="140%" height="140%">
            <feDropShadow dx="0" dy="8" stdDeviation="10" floodColor="#0ea5c0" floodOpacity="0.35" />
          </filter>
          <filter id="coinShadow" x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx="0" dy="3" stdDeviation="4" floodColor="#b45309" floodOpacity="0.30" />
          </filter>
          {/* Inner shine */}
          <radialGradient id="shine" cx="30%" cy="22%" r="50%">
            <stop offset="0%" stopColor="white" stopOpacity="0.28" />
            <stop offset="100%" stopColor="white" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Receipt and leaves add depth behind the wallet. */}
        <path d="M43 20 Q42 14 50 16 L91 24 Q98 26 96 34 L88 76 L39 65 Z" fill="#f8fbf8" />
        <path d="M53 29 L83 35 M51 41 L78 46" stroke="#bfd3d1" strokeWidth="4" strokeLinecap="round" />
        <text x="52" y="59" fontSize="13" fontWeight="800" fill="#9bb8b8" fontFamily="system-ui">₹</text>
        <path d="M39 91 C15 76 11 59 15 46 C31 51 43 65 47 85 Z" fill="url(#leaf)" />
        <path d="M38 91 C25 75 20 61 17 49" stroke="#b5ffe0" strokeOpacity="0.5" strokeWidth="1.5" fill="none" />
        <path d="M44 99 C23 97 10 86 6 72 C23 68 40 78 49 92 Z" fill="url(#leaf)" />
        <path d="M45 96 C31 86 20 79 9 75" stroke="#b5ffe0" strokeOpacity="0.5" strokeWidth="1.5" fill="none" />
        <rect x="48" y="42" width="69" height="67" rx="13" fill="#087f83" opacity="0.88" />
        <rect x="44" y="39" width="68" height="68" rx="13" fill="#32d99e" opacity="0.85" />

        {/* ── Wallet body ── */}
        <g filter="url(#walletShadow)">
          {/* Main rectangle body */}
          <rect x="12" y="52" width="100" height="72" rx="16" fill="url(#wBody)" />

          {/* Inner shine on body */}
          <rect x="12" y="52" width="100" height="72" rx="16" fill="url(#shine)" />

          {/* Wallet flap — curved top */}
          <path
            d="M12 68 C12 58 20 52 30 52 L94 52 C104 52 112 58 112 68 L112 80 C112 80 90 72 62 72 C34 72 12 80 12 80 Z"
            fill="url(#wFlap)"
          />

          {/* Flap fold highlight */}
          <path
            d="M14 75 C20 69 38 65 62 65 C86 65 104 69 110 75"
            stroke="white" strokeOpacity="0.25" strokeWidth="1.5" fill="none"
          />

          {/* Card slot line */}
          <rect x="22" y="96" width="68" height="8" rx="4" fill="white" fillOpacity="0.18" />
          <rect x="22" y="110" width="44" height="6" rx="3" fill="white" fillOpacity="0.12" />

          {/* Clasp circle */}
          <circle cx="98" cy="88" r="7" fill="white" fillOpacity="0.22" />
          <circle cx="98" cy="88" r="4" fill="white" fillOpacity="0.35" />
        </g>

        {/* ── Floating coin — back ── */}
        <motion.g
          animate={{ y: [0, -4, 0], rotate: [-5, 5, -5] }}
          transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut", delay: 0.4 }}
          style={{ transformOrigin: "95px 38px" }}
        >
          <ellipse cx="95" cy="44" rx="18" ry="6" fill="#c27c00" fillOpacity="0.25" />
          <circle cx="95" cy="30" r="18" fill="url(#coin1)" filter="url(#coinShadow)" />
          <circle cx="95" cy="30" r="14" fill="url(#coin2)" />
          {/* Rupee symbol */}
          <text x="95" y="35.5" textAnchor="middle" fontSize="13" fontWeight="800" fill="#92570a" fontFamily="system-ui">₹</text>
        </motion.g>

        {/* ── Floating coin — front ── */}
        <motion.g
          animate={{ y: [0, -6, 0], rotate: [5, -3, 5] }}
          transition={{ duration: 3.0, repeat: Infinity, ease: "easeInOut", delay: 0.9 }}
          style={{ transformOrigin: "108px 56px" }}
        >
          <ellipse cx="108" cy="62" rx="13" ry="4" fill="#c27c00" fillOpacity="0.20" />
          <circle cx="108" cy="50" r="13" fill="url(#coin1)" filter="url(#coinShadow)" />
          <circle cx="108" cy="50" r="9.5" fill="url(#coin2)" />
          <text x="108" y="54.5" textAnchor="middle" fontSize="9" fontWeight="800" fill="#92570a" fontFamily="system-ui">₹</text>
        </motion.g>

        {/* Foreground coin ties the larger illustration to the balance theme. */}
        <motion.g
          animate={{ y: [0, -3, 0], rotate: [-4, 3, -4] }}
          transition={{ duration: 3.4, repeat: Infinity, ease: "easeInOut", delay: 0.6 }}
          style={{ transformOrigin: "31px 101px" }}
        >
          <circle cx="31" cy="99" r="19" fill="url(#coin1)" filter="url(#coinShadow)" />
          <circle cx="31" cy="99" r="15" fill="url(#coin2)" />
          <text x="31" y="105" textAnchor="middle" fontSize="16" fontWeight="800" fill="#92570a" fontFamily="system-ui">₹</text>
        </motion.g>

        {/* ── Sparkles ── */}
        {/* Top-left sparkle */}
        <motion.g animate={{ opacity: [0.5, 1, 0.5], scale: [0.8, 1.2, 0.8] }}
          transition={{ duration: 2.1, repeat: Infinity, delay: 0.2 }}
          style={{ transformOrigin: "30px 42px" }}>
          <path d="M30 36 L31.5 42 L30 48 L28.5 42 Z" fill="white" fillOpacity="0.9" />
          <path d="M24 42 L30 43.5 L36 42 L30 40.5 Z" fill="white" fillOpacity="0.9" />
        </motion.g>

        {/* Bottom-right sparkle */}
        <motion.g animate={{ opacity: [0.4, 1, 0.4], scale: [0.7, 1.1, 0.7] }}
          transition={{ duration: 2.6, repeat: Infinity, delay: 1.1 }}
          style={{ transformOrigin: "118px 100px" }}>
          <path d="M118 95 L119 100 L118 105 L117 100 Z" fill="white" fillOpacity="0.8" />
          <path d="M113 100 L118 101 L123 100 L118 99 Z" fill="white" fillOpacity="0.8" />
        </motion.g>

        {/* Small dot sparkle */}
        <motion.circle cx="22" cy="58" r="2.5" fill="white" fillOpacity="0.7"
          animate={{ opacity: [0.4, 0.9, 0.4] }}
          transition={{ duration: 1.8, repeat: Infinity, delay: 0.7 }} />
      </svg>
    </motion.div>
  );
}
