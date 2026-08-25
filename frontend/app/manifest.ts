import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Netka Academy",
    short_name: "Netka Academy",
    description: "ระบบ Learning Management System ภายในองค์กร",
    start_url: "/",
    display: "standalone",
    background_color: "#14213D",
    theme_color: "#14213D",
    lang: "th",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}