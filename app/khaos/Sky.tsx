"use client";

import { useEffect, useRef } from "react";
import { SKY_SHADER } from "./sky-shader";

const VERTEX = "attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }";
const MAX_PIXELS = 5e5;

// Null when this browser cannot run the shader.
function prepare(gl: WebGLRenderingContext): WebGLProgram | null {
  const program = gl.createProgram();
  if (!program) return null;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, SKY_SHADER],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, "a");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  return program;
}

// Decoration only. Whatever goes wrong, the plain dark page stays.
export function Sky() {
  const holder = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // A canvas per mount: a context given up on leaving cannot be had again.
    const canvas = document.createElement("canvas");
    canvas.className = "h-full w-full";
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false });
    if (!gl) return;
    const release = () => gl.getExtension("WEBGL_lose_context")?.loseContext();
    const program = prepare(gl);
    if (!program) return release();
    holder.current!.append(canvas);

    const uniform = (name: string) => gl.getUniformLocation(program, name);
    const [mid, unit, time, incl, azim] = ["u_mid", "u_unit", "u_time", "u_incl", "u_azim"].map(uniform);
    gl.uniform1f(uniform("u_dist"), 14);
    gl.uniform1f(uniform("u_glow"), 1.5);

    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const view = { t: 0, incl: 0.16, azim: -0.2 };
    let quality = 1;
    let dirty = true;
    const size = () => {
      const { innerWidth: w, innerHeight: h } = window;
      const s = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (w * h))) * quality;
      canvas.width = Math.round(w * s);
      canvas.height = Math.round(h * s);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(mid, canvas.width / 2, canvas.height * (w < 821 ? 0.615 : 0.6));
      gl.uniform1f(unit, Math.min(canvas.height * 0.64, canvas.width * 0.66));
      dirty = true;
    };
    size();

    // Mouse only: a swipe must keep scrolling the page.
    let drag: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0 || (e.target as Element).closest("a")) return;
      drag = { x: e.clientX, y: e.clientY };
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      view.azim += (e.clientX - drag.x) * 0.006;
      view.incl = Math.max(-1.35, Math.min(1.35, view.incl + (e.clientY - drag.y) * 0.006));
      drag = { x: e.clientX, y: e.clientY };
      dirty = true;
    };
    const up = () => {
      drag = null;
    };

    let raf = 0;
    let last = 0;
    let slow = 0;
    const frame = (ts: number) => {
      raf = requestAnimationFrame(frame);
      const gap = ts - last;
      if (document.hidden || gap < 30) return; // 30 pictures a second are enough
      last = ts;
      if (!still.matches) {
        view.t += Math.min(gap, 100) / 1000;
        dirty = true;
      }
      // A long gap is a tab coming back, not a slow machine.
      slow = !still.matches && gap > 50 && gap < 1000 ? slow + 1 : 0;
      if (slow > 8 && quality > 0.45) {
        quality *= 0.8;
        slow = 0;
        size();
      }
      if (!dirty) return;
      dirty = false;
      gl.uniform1f(time, view.t);
      gl.uniform1f(incl, view.incl);
      gl.uniform1f(azim, view.azim);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    raf = requestAnimationFrame(frame);

    const listeners = [["resize", size], ["pointerdown", down], ["pointermove", move], ["pointerup", up], ["pointercancel", up]] as const;
    for (const [type, on] of listeners) window.addEventListener(type, on as EventListener);
    const stop = () => {
      cancelAnimationFrame(raf);
      for (const [type, on] of listeners) window.removeEventListener(type, on as EventListener);
      canvas.remove();
    };
    canvas.addEventListener("webglcontextlost", stop);
    return () => {
      canvas.removeEventListener("webglcontextlost", stop);
      stop();
      release();
    };
  }, []);

  return <div ref={holder} aria-hidden="true" className="pointer-events-none fixed inset-0" />;
}
