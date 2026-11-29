const HUES = [["#8b5cf6", "#22d3ee"], ["#f472b6", "#fbbf24"], ["#22d3ee", "#a3e635"], ["#fbbf24", "#f472b6"], ["#a3e635", "#8b5cf6"]];

export function Avatar({ first, last, size = 44 }: { first: string; last: string; size?: number }) {
  const k = [...(first + last)].reduce((a, c) => a + c.charCodeAt(0), 0) % HUES.length;
  const [a, b] = HUES[k];
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center rounded-full font-medium text-white" style={{ width: size, height: size, background: `linear-gradient(135deg, ${a}, ${b})`, fontSize: size * 0.36 }}>
      <span className="absolute inset-[1.5px] rounded-full bg-night-2/80" />
      <span className="relative">{(first[0] ?? "") + (last[0] ?? "")}</span>
    </span>
  );
}
