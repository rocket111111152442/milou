import { useRef } from "react";
import { motion, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { FilmButton } from "./Film";

export function LandingFilm() {
  const section = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: section, offset: ["start end", "end start"] });
  const progress = useSpring(scrollYProgress, { stiffness: 105, damping: 26, restDelta: 0.001 });
  const textY = useTransform(progress, [0.08, 0.52, 1], [46, 0, -21]);
  const textOpacity = useTransform(progress, [0.08, 0.38, 1], [0.52, 1, 1]);
  const posterY = useTransform(progress, [0.08, 0.57, 1], [66, 5, -30]);
  const posterTilt = useTransform(progress, [0.08, 0.54, 1], [13, 0, -4]);
  const posterScale = useTransform(progress, [0.08, 0.56, 1], [0.91, 1, 0.98]);
  const beforeX = useTransform(progress, [0.06, 0.53, 1], ["-15%", "-3%", "1%"]);
  const beforeY = useTransform(progress, [0.06, 0.53, 1], [32, -30, -61]);
  const beforeTilt = useTransform(progress, [0.06, 0.53, 1], [-21, -13, -8]);
  const afterX = useTransform(progress, [0.14, 0.66, 1], ["16%", "4%", "0%"]);
  const afterY = useTransform(progress, [0.14, 0.66, 1], [78, 17, 8]);
  const afterTilt = useTransform(progress, [0.14, 0.66, 1], [21, 12, 8]);

  return (
    <section ref={section} id="demonstration" className="paper-film-section" aria-labelledby="paper-film-title">
      <motion.div className="paper-film-copy" style={reduce ? undefined : { y: textY, opacity: textOpacity }}>
        <span className="paper-film-duration">Le film · 49 s</span>
        <h2 id="paper-film-title">Une journée<br />avec Waverti.</h2>
        <p>D’une boîte qui déborde à une journée bien rangée.</p>
        <FilmButton className="paper-btn paper-btn-video"><span className="paper-play" aria-hidden="true">▶</span>Voir le film</FilmButton>
      </motion.div>
      <div className="paper-film-visual">
        <motion.div className="paper-film-reel paper-film-reel-before" aria-hidden="true"
          style={reduce ? undefined : { x: beforeX, y: beforeY, rotateZ: beforeTilt }}>
          <img src="/film-messages.webp" width="640" height="360" alt="" loading="lazy" decoding="async" />
        </motion.div>
        <motion.div className="paper-film-reel paper-film-reel-after" aria-hidden="true"
          style={reduce ? undefined : { x: afterX, y: afterY, rotateZ: afterTilt }}>
          <img src="/film-agenda.webp" width="640" height="360" alt="" loading="lazy" decoding="async" />
        </motion.div>
        <motion.div className="paper-film-front"
          style={reduce ? undefined : { y: posterY, rotateX: posterTilt, scale: posterScale }}>
          <FilmButton className="paper-film-card" aria-label="Voir le film Waverti">
            <img src="/waverti-film-poster.webp" width="1280" height="720" alt="" loading="lazy" decoding="async" />
            <span className="paper-film-card-play" aria-hidden="true">▶</span>
          </FilmButton>
        </motion.div>
      </div>
    </section>
  );
}
