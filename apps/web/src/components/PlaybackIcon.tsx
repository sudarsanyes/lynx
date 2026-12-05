export type PlaybackIconName = "play" | "pause" | "stop";

type PlaybackIconProps = {
  name: PlaybackIconName;
};

export function PlaybackIcon({ name }: PlaybackIconProps) {
  return (
    <svg
      className="transport-icon"
      viewBox="0 0 32 32"
      aria-hidden="true"
      focusable="false"
    >
      {name === "play" && <path d="M8 4.5 27 16 8 27.5z" />}
      {name === "pause" && (
        <>
          <rect x="5" y="4" width="8" height="24" />
          <rect x="19" y="4" width="8" height="24" />
        </>
      )}
      {name === "stop" && <rect x="5" y="5" width="22" height="22" />}
    </svg>
  );
}