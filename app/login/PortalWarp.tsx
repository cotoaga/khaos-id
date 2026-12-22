"use client";

import { useEffect, useRef } from "react";
import { WARP_SHADER } from "./warp-shader";

const SECONDS = 3;
const ramp = (t: number, from: number, to: number) =>
  Math.min(1, Math.max(0, (t - from) / (to - from)));

// Returns a function that draws second t, or null when this browser cannot.
function prepare(canvas: HTMLCanvasElement): ((t: number) => void) | null {
  const gl = canvas.getContext("webgl");
  const program = gl?.createProgram();
  if (!gl || !program) return null;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, "attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }"],
    [gl.FRAGMENT_SHADER, WARP_SHADER],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, "p");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  gl.viewport(0, 0, canvas.width, canvas.height);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  gl.uniform2f(uniform("uRes"), canvas.width, canvas.height);
  gl.uniform1f(uniform("uMotion"), 1);
  const [time, flash] = [uniform("uTime"), uniform("uFlash")];
  return (t) => {
    gl.uniform1f(time, t + 0.35 * t * t);
    gl.uniform1f(flash, ramp(t, 2.1, 2.8));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

// Only plays the picture: the server has already signed the person in and
// chosen the target. Whatever goes wrong here, the way on stays open.
export function PortalWarp({ target }: { target: string }) {
  const veilRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    // Replaces the login page: going back must not end on a finished warp.
    const go = () => window.location.replace(target);
    const veil = veilRef.current!;
    const canvas = canvasRef.current!;
    const draw = prepare(canvas);
    if (!draw) return go();

    let raf = 0;
    let start: number | null = null;
    const frame = (ts: number) => {
      start ??= ts;
      const t = (ts - start) / 1000;
      veil.style.clipPath = `circle(${75 * ramp(t, 0, 0.7)}% at 50% 50%)`;
      canvas.style.opacity = String(1 - ramp(t, 2.6, SECONDS));
      draw(t);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    // A timer, not the last frame: hidden tabs draw none.
    const timer = setTimeout(go, SECONDS * 1000);
    const onKey = (e: KeyboardEvent) => {
      if (!e.repeat) go();
    };
    window.addEventListener("click", go);
    window.addEventListener("keydown", onKey);
    canvas.addEventListener("webglcontextlost", go);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      window.removeEventListener("click", go);
      window.removeEventListener("keydown", onKey);
      canvas.removeEventListener("webglcontextlost", go);
    };
  }, [target]);

  return (
    <div
      ref={veilRef}
      aria-hidden="true"
      className="fixed inset-0 z-50 bg-bg-primary"
      style={{ clipPath: "circle(0%)" }}
    >
      <canvas ref={canvasRef} className="h-full w-full" />
    </div>
  );
}
