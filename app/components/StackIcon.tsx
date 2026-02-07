"use client";

import Image from "next/image";
import { useMemo, useState } from "react";

type StackIconProps = {
  icon: string;
  name: string;
  size?: number;
};

export default function StackIcon({ icon, name, size = 40 }: StackIconProps) {
  const [didFail, setDidFail] = useState(false);

  const initials = useMemo(
    () =>
      name
        .split(" ")
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase(),
    [name]
  );

  if (didFail) {
    return (
      <div
        className="grid place-items-center rounded-xl bg-black/5 text-xs font-semibold text-ink/70"
        style={{ width: size, height: size }}
      >
        {initials}
      </div>
    );
  }

  return (
    <Image
      alt={`${name} logo`}
      className="rounded-xl bg-white/90 ring-1 ring-black/5"
      height={size}
      loading="lazy"
      src={`https://cdn.simpleicons.org/${icon}`}
      style={{ padding: Math.max(2, Math.round(size * 0.2)) }}
      width={size}
      unoptimized
      onError={() => setDidFail(true)}
    />
  );
}
