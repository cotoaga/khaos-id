"use client";

import { useEffect, useRef } from "react";

// The KHAOS sigil: geometry and motion of khaos-sigil.js in map-cotoaga-ai, on a
// plain 2D canvas (COT-389). Monochrome by doctrine: no colour here.

type Point = [number, number, number];

const DISTANCE = 6.8;
const DIRECTIONS: Point[] = [-1, 1].flatMap((x) =>
  [-1, 1].flatMap((y) => [-1, 1].map((z): Point => [x, y, z].map((n) => n / Math.sqrt(3)) as Point)),
);
const rotateY = ([x, y, z]: Point, a: number): Point =>
  [x * Math.cos(a) + z * Math.sin(a), y, z * Math.cos(a) - x * Math.sin(a)];
const rotateX = ([x, y, z]: Point, a: number): Point =>
  [x, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];

function draw(c: CanvasRenderingContext2D, px: number, t: number) {
  c.clearRect(0, 0, px, px);
  const focal = px / 2 / Math.tan((19 * Math.PI) / 180); // 38 degrees field of view
  const project = (p: Point) => {
    const [x, y, z] = rotateX(rotateY(p, -t), 0.45 * Math.sin(t * 0.6));
    const s = focal / (DISTANCE - z);
    return { x: px / 2 + x * s, y: px / 2 - y * s, z, s };
  };
  const parts = DIRECTIONS.map((direction) => {
    const v = rotateX(rotateY(direction, -t * 0.18), Math.sin(t * 0.4) * 0.08);
    const at = (k: number) => project(v.map((n) => n * k) as Point);
    const [a, b, e] = [at(0.18), at(1.73), at(2.15)];
    return {
      z: b.z,
      paint() {
        const grey = Math.round(195 + 35 * b.z);
        const dx = e.x - b.x;
        const dy = e.y - b.y;
        const length = Math.hypot(dx, dy) || 1;
        const r = 0.165 * b.s;
        c.strokeStyle = c.fillStyle = `rgb(${grey},${grey},${grey})`;
        c.lineWidth = 0.11 * b.s;
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
        c.stroke();
        // The cone: its round base, then its tip.
        const side = Math.min(1, length / (0.42 * b.s));
        c.beginPath();
        c.ellipse(b.x, b.y, r * Math.sqrt(1 - side * side * 0.99), r, Math.atan2(dy, dx), 0, 7);
        c.fill();
        c.beginPath();
        c.moveTo(b.x - (dy / length) * r, b.y + (dx / length) * r);
        c.lineTo(e.x, e.y);
        c.lineTo(b.x + (dy / length) * r, b.y - (dx / length) * r);
        c.fill();
      },
    };
  });
  // The singularity and its two halos.
  parts.push({
    z: 0,
    paint() {
      const o = project([0, 0, 0]);
      for (const [r, alpha] of [
        [0.62 * (1 + 0.25 * Math.sin(t * 1.7 + 1.2)), 0.08],
        [0.34 * (1 + 0.18 * Math.sin(t * 2.8 + 0.6)), 0.25],
        [0.16 * (1 + 0.1 * Math.sin(t * 2.8)), 1],
      ]) {
        c.fillStyle = `rgba(255,255,255,${alpha})`;
        c.beginPath();
        c.arc(o.x, o.y, r * o.s, 0, 7);
        c.fill();
      }
    },
  });
  // Cosmic Balance ring
  c.strokeStyle = "rgba(250,251,251,.42)";
  c.lineWidth = Math.max(1, px / 160);
  c.beginPath();
  for (let i = 0; i <= 72; i++) {
    const a = (i * Math.PI) / 36;
    const p = project([2.05 * Math.cos(a), 0, 2.05 * Math.sin(a)]);
    c.lineTo(p.x, p.y);
  }
  c.stroke();
  parts.sort((a, b) => a.z - b.z).forEach((part) => part.paint());
}

export function Sigil() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const c = canvas.getContext("2d");
    if (!c) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;
    let last = 0;
    let drawn = "";
    const frame = (ts: number) => {
      raf = requestAnimationFrame(frame);
      if (document.hidden || ts - last < 30) return;
      last = ts;
      const px = Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 2));
      const t = still.matches ? 0.7 : ts * 0.00027; // 0.7 is a flattering three-quarter view
      if (drawn === `${px} ${t}`) return;
      drawn = `${px} ${t}`;
      if (canvas.width !== px) canvas.width = canvas.height = px;
      draw(c, px, t);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="-mt-1.5 -mr-1.5 size-21 flex-none min-[821px]:-mt-2 min-[821px]:-mr-2 min-[821px]:size-36"
    />
  );
}
