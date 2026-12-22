"use client";

import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { loginAction, loginForWarpAction } from "@/app/(auth)/actions";
import { PortalWarp } from "./PortalWarp";

function canWarp(): boolean {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  return document.createElement("canvas").getContext("webgl") !== null;
}

// Without JavaScript, WebGL or motion this stays a plain form, and the server
// redirects.
export function LoginForm({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (!canWarp()) return;
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => setTarget(await loginForWarpAction(formData)));
  };

  return (
    <>
      <form action={loginAction} onSubmit={onSubmit} className="flex flex-col gap-3">
        {children}
      </form>
      {target ? <PortalWarp target={target} /> : null}
    </>
  );
}
