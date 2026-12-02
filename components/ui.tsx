"use client";

import { useState } from "react";

/** Foto de perfil o, si no hay, la inicial del apodo. */
export function Avatar({ name, src, size = 36 }: { name: string; src?: string | null; size?: number }) {
  const [failed, setFailed] = useState(false);
  const initial = (name.trim()[0] ?? "?").toUpperCase();
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.48) }}>
      {src && !failed ? <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} /> : initial}
    </span>
  );
}

/** Cara del jugador dentro del disco de la cancha. */
export function Face({ name, src }: { name: string; src?: string | null }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="face">
      {src && !failed ? <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} /> : (name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}

const CREST_COLORS = ["#2f6bff", "#e11d48", "#16a34a", "#f59e0b", "#7c3aed", "#0891b2", "#ea580c", "#db2777"];

/** Escudo del grupo: color según el nombre y sus iniciales. */
export function Crest({ name, size = 44 }: { name: string; size?: number }) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const color = CREST_COLORS[h % CREST_COLORS.length];
  const letters = name
    .split(/\s+/)
    .filter((w) => w.length > 2 || /^[A-Z0-9]+$/.test(w))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || name.slice(0, 2).toUpperCase();
  return (
    <svg className="crest" width={size} height={size * 1.15} viewBox="0 0 40 46" aria-hidden="true">
      <path d="M20 1 L38 6 V22 C38 33 30 41 20 45 C10 41 2 33 2 22 V6 Z" fill="#fff" />
      <path d="M20 4.5 L35 8.6 V22 C35 31.4 28.4 38.2 20 41.7 C11.6 38.2 5 31.4 5 22 V8.6 Z" fill={color} />
      <path d="M5 16 H35 V21 H5 Z" fill="rgba(255,255,255,.22)" />
      <text x="20" y="31" textAnchor="middle" fontFamily="var(--font-display)" fontWeight="800" fontSize="15" fill="#fff">
        {letters}
      </text>
    </svg>
  );
}

/** Camiseta del equipo. */
export function Kit({ color, stroke = "rgba(255,255,255,.5)" }: { color: string; stroke?: string }) {
  return (
    <svg className="kit" viewBox="0 0 24 22" aria-hidden="true">
      <path d="M8 1 L4 2.5 L1 7 L4.5 9.5 L6 8 V21 H18 V8 L19.5 9.5 L23 7 L20 2.5 L16 1 C15 3 13.6 4 12 4 C10.4 4 9 3 8 1 Z" fill={color} stroke={stroke} strokeWidth="1" />
    </svg>
  );
}

/** Logo: escudo azul con balón. */
export function Logo({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size * 1.12} viewBox="0 0 40 45" aria-hidden="true">
      <path d="M20 1 L38 6 V22 C38 33 30 41 20 44.5 C10 41 2 33 2 22 V6 Z" fill="#fff" />
      <path d="M20 4.2 L35 8.4 V22 C35 31 28.6 37.8 20 41.2 C11.4 37.8 5 31 5 22 V8.4 Z" fill="#0a1830" />
      <circle cx="20" cy="22" r="10" fill="#fff" />
      <path d="M20 16.6 L24.4 19.8 L22.7 25 H17.3 L15.6 19.8 Z" fill="#0a1830" />
      <path d="M20 12 V16.6 M24.4 19.8 L29.4 18.5 M22.7 25 L25.8 29.4 M17.3 25 L14.2 29.4 M15.6 19.8 L10.6 18.5" stroke="#0a1830" strokeWidth="1.3" />
    </svg>
  );
}
