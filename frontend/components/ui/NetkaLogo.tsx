// Netka brand mark — the real official "netka Academy" lockup (faceted red
// triangle + circular cutout, "netka" and "Academy" stacked underneath) as a
// single image (public/netka-logo.png). A previous version of this
// component recreated the mark in SVG/CSS and rendered "netka"/"Academy" as
// separate HTML spans because no source image was available yet — now that
// the real asset exists, rendering it as one image is what actually matches
// the source lockup's proportions (icon and "netka" share a row, "Academy"
// sits on its own row below at roughly 60% width — not reproducible as a
// side-by-side icon+text layout). Sized via `height`; width follows from the
// asset's fixed aspect ratio so it's never stretched/squashed.
const LOGO_ASPECT_RATIO = 1200 / 458;

export function NetkaLogo({ height = 44, className = "" }: { height?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- fixed brand
    // asset, not worth next/image's overhead for a single small lockup
    <img
      src="/netka-logo.png"
      alt="netka Academy"
      height={height}
      width={Math.round(height * LOGO_ASPECT_RATIO)}
      className={className}
      style={{ height, width: "auto", objectFit: "contain", flexShrink: 0 }}
    />
  );
}
