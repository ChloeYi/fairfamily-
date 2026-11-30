// The generated pastel 3D icon set (public/img/icons/*.webp), shown as round
// badges. `dim` greys an icon out for inactive states (e.g. bottom nav).
export default function CuteIcon({ name, size = 24, dim = false, style }) {
  return (
    <img
      src={`${process.env.PUBLIC_URL || ""}/img/icons/${name}.webp`}
      alt=""
      width={size}
      height={size}
      draggable={false}
      style={{
        width: size, height: size, borderRadius: "50%", display: "block",
        filter: dim ? "grayscale(0.85) opacity(0.6)" : "none",
        transition: "filter 0.25s",
        ...style,
      }}
    />
  );
}
