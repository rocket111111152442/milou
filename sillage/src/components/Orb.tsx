export type OrbState = "idle" | "listening" | "thinking" | "speaking";

export function Orb({ state = "idle", size = 168 }: { state?: OrbState; size?: number }) {
  return (
    <div className="relative" style={{ width: size, height: size }}>
      {state === "listening" && (
        <>
          <span className="ring" />
          <span className="ring" style={{ animationDelay: "0.7s" }} />
        </>
      )}
      <div className="orb h-full w-full" data-state={state}>
        <div className="orb-glow" />
        <div className="orb-spin" />
        <div className="orb-core" />
        <div className="orb-sheen" />
      </div>
    </div>
  );
}
