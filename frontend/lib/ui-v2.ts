"use client";

import { useEffect, useState } from "react";

// `ui_v2` feature flag (redesign spec). Resolution order:
//   1. ?ui=v2 / ?ui=v1 in the URL (stored, so it sticks for that browser/user)
//   2. the stored choice (localStorage "netka-ui-v2")
//   3. build-time default NEXT_PUBLIC_UI_V2: "all" turns v2 on for everyone,
//      anything else ("optin", the default) keeps v1 until someone opts in.
// app/layout.tsx runs the same logic before first paint to set html.ui-v2.
export const UI_V2_STORAGE_KEY = "netka-ui-v2";

export function resolveUiV2(stored: string | null, buildDefault: string | undefined): boolean {
  if (stored === "v2") return true;
  if (stored === "v1") return false;
  return buildDefault === "all";
}

export function setUiV2(on: boolean) {
  try {
    localStorage.setItem(UI_V2_STORAGE_KEY, on ? "v2" : "v1");
  } catch {
    /* storage blocked: choice lasts for this page only */
  }
  document.documentElement.classList.toggle("ui-v2", on);
}

export function useUiV2(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    setOn(document.documentElement.classList.contains("ui-v2"));
    const obs = new MutationObserver(() => setOn(document.documentElement.classList.contains("ui-v2")));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);
  return on;
}
