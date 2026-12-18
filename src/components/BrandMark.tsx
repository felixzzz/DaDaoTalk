import type { SVGProps } from "react";

export function BrandMark({
  className = "h-5 w-5",
  ...props
}: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      {...props}
    >
      {/* Twin acoustic wave / dialogue pillar mark */}
      <rect x="3" y="8" width="2.5" height="8" rx="1.25" fill="currentColor" opacity="0.55" />
      <rect x="7.5" y="4.5" width="2.5" height="15" rx="1.25" fill="currentColor" />
      <rect x="12" y="7" width="2.5" height="10" rx="1.25" fill="#c96a22" />
      <rect x="16.5" y="3.5" width="2.5" height="13" rx="1.25" fill="currentColor" />
      <circle cx="17.75" cy="19.25" r="1.4" fill="#c96a22" />
    </svg>
  );
}
