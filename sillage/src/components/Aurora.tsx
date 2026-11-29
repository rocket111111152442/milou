/** Fond vivant : trois nappes de couleur qui dérivent lentement (dégradés radiaux, aucun flou animé). */
export function Aurora() {
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden>
      <div className="aurora-blob left-[-20vw] top-[-25vh] h-[75vh] w-[75vh]" style={{ background: "radial-gradient(circle, rgba(139,92,246,0.42), transparent 65%)" }} />
      <div className="aurora-blob right-[-25vw] top-[10vh] h-[80vh] w-[80vh]" style={{ background: "radial-gradient(circle, rgba(34,211,238,0.26), transparent 65%)", animationDuration: "32s", animationDelay: "-8s" }} />
      <div className="aurora-blob bottom-[-35vh] left-[10vw] h-[80vh] w-[80vh]" style={{ background: "radial-gradient(circle, rgba(244,114,182,0.24), transparent 65%)", animationDuration: "38s", animationDelay: "-16s" }} />
      <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse at 50% 120%, rgba(7,7,12,0) 0%, rgba(7,7,12,0.85) 70%)" }} />
      <div className="absolute inset-0 opacity-[0.035] mix-blend-overlay" style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)'/%3E%3C/svg%3E\")" }} />
    </div>
  );
}
