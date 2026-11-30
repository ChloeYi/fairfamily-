import { useState } from "react";

// Season 2 default avatar: a soft watercolor blob in the child's color with the
// first letter of the name. No faces, so it works for every family. The old
// illustrated set stays available via variant="illustrated" (and a future
// diverse illustration pack can plug in the same way).
export const AVATAR_KEYS = ["🌸", "⚡", "🌻", "🦋", "🌈", "⭐", "🎯", "🔥"];

const FILES = {
  "🌸": "avatar-1", "⚡": "avatar-2", "🌻": "avatar-3", "🦋": "avatar-4",
  "🌈": "avatar-5", "⭐": "avatar-6", "🎯": "avatar-7", "🔥": "avatar-8",
};

export const avatarSrc = (emoji) =>
  `${process.env.PUBLIC_URL || ""}/img/avatars/${FILES[emoji] || "avatar-1"}.webp`;

const initialOf = (name) => {
  const ch = Array.from((name || "").trim())[0];
  return ch ? ch.toUpperCase() : "·";
};

export default function KidAvatar({ emoji, name, size = 48, color = "#e8648f", ring = true, variant = "blob", style }) {
  const [broken, setBroken] = useState(false);

  if (variant === "illustrated" && !broken) {
    return (
      <img
        src={avatarSrc(emoji)}
        alt=""
        width={size}
        height={size}
        onError={() => setBroken(true)}
        style={{
          width: size, height: size, borderRadius: "50%", objectFit: "cover", display: "block",
          boxShadow: ring ? `0 0 0 2px #fff, 0 0 0 4px ${color}55` : undefined,
          ...style,
        }}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      style={{
        width: size, height: size, borderRadius: "50%", position: "relative",
        display: "flex", alignItems: "center", justifyContent: "center",
        background: `radial-gradient(circle at 32% 28%, ${color}66 0%, ${color}38 55%, ${color}22 100%)`,
        boxShadow: ring ? `0 0 0 2px #fff, 0 0 0 4px ${color}55` : undefined,
        color,
        fontFamily: "'Gaegu','Nanum Pen Script',cursive",
        fontWeight: 700,
        fontSize: size * 0.5,
        lineHeight: 1,
        flex: "0 0 auto",
        ...style,
      }}
    >
      {initialOf(name)}
    </div>
  );
}
