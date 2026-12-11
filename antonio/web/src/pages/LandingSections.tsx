import { useRef, type ReactNode } from "react";
import { motion, useInView, useReducedMotion, useScroll, useTransform } from "motion/react";
import { Link } from "react-router-dom";
import { OFFERS } from "@antonio/shared";
import { Icon } from "../components/Icons";
import "../landing-sections.css";

type Services = {
  google?: boolean;
  microsoft?: boolean;
  ai?: boolean;
  voice?: boolean;
  automationApi?: boolean;
};

type LandingSectionsProps = {
  billingEnabled: boolean;
  isSignedIn: boolean;
  services?: Services;
};

const week = [
  { day: "Lun", date: "16" },
  { day: "Mar", date: "17" },
  { day: "Mer", date: "18" },
  { day: "Jeu", date: "19" },
  { day: "Ven", date: "20" },
];

const faq = [
  { question: "Que puis-je essayer sans connecter ma boîte mail ?", answer: "Créez votre compte et choisissez le mode démo pour explorer l’assistant avec des exemples fictifs. Vous pouvez aussi personnaliser votre espace avant de connecter vos outils." },
  { question: "Waverti envoie-t-il des e-mails à ma place ?", answer: "Waverti peut préparer un brouillon pour votre validation. Les actions automatiques suivent les règles et les autorisations que vous choisissez dans votre espace." },
  { question: "Puis-je parler à Waverti ?", answer: "Les offres Pro et Business incluent des minutes de voix chaque mois. La fonction dépend de l’activation du service et de l’autorisation du microphone sur votre appareil." },
  { question: "La création de compte est-elle payante ?", answer: "L’inscription est gratuite et ne demande aucune carte bancaire. Un abonnement commence lorsque vous confirmez votre achat sur Stripe." },
  { question: "Comment gérer mes accès et mes données ?", answer: "Dans votre espace, vous pouvez modifier les préférences de l’assistant, déconnecter vos outils, exporter vos données ou supprimer votre compte." },
] as const;

function Entrance({ children, className, decorative }: { children: ReactNode; className: string; decorative?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref, { once: true, amount: decorative ? 0.24 : 0.12 });
  return <div ref={ref} className={className} aria-hidden={decorative || undefined} data-story-art={decorative ? "true" : undefined} data-story-visible={visible ? "true" : undefined}>
    {children}
  </div>;
}

function Features() {
  return <section id="fonctionnalites" className="landing-story-section landing-story-features" aria-labelledby="landing-features-title">
    <Entrance className="landing-story-heading">
      <h2 id="landing-features-title">Tout ce qui compte, <em>au bon endroit.</em></h2>
      <p>Vos e-mails, votre agenda et vos priorités dans un espace qui vous ressemble.</p>
    </Entrance>
    <div className="landing-story-bento">
      <Entrance className="landing-story-tile landing-story-mail">
        <div className="landing-story-tile-copy">
          <span className="landing-story-label"><Icon.Mail /> Messages</span>
          <h3>Vos réponses commencent ici.</h3>
          <p>Repérez les demandes importantes. Waverti prépare des brouillons avec votre ton, prêts à relire.</p>
        </div>
        <Entrance className="landing-story-mail-art" decorative>
          <div className="landing-story-mail-card">
            <div className="landing-story-mail-head"><span className="landing-story-avatar">SM</span><span><b>Sophie Martin</b><small>Un créneau pour jeudi ?</small></span><time>08:42</time></div>
          </div>
          <div className="landing-story-draft-card">
            <div><Icon.Spark /> <b>Brouillon prêt à relire</b></div>
            <p>Bonjour Sophie,<br />Jeudi à 14 h, cela vous conviendrait&nbsp;?</p>
            <span><Icon.Check /> Votre validation</span>
          </div>
        </Entrance>
      </Entrance>
      <Entrance className="landing-story-tile landing-story-calendar">
        <div className="landing-story-tile-copy">
          <span className="landing-story-label"><Icon.Calendar /> Agenda</span>
          <h3>Trouvez le bon moment.</h3>
          <p>Retrouvez votre programme et préparez des créneaux selon vos disponibilités.</p>
        </div>
        <Entrance className="landing-story-calendar-art" decorative>
          <div className="landing-story-calendar-card">
            <div className="landing-story-cal-head"><b>Cette semaine</b><span>‹ &nbsp; ›</span></div>
            <div className="landing-story-week">{week.map(({ day, date }) => <div key={date} data-highlight={day === "Jeu" ? "true" : undefined}><span>{day}</span><b>{date}</b></div>)}</div>
            <div className="landing-story-cal-event"><span /> <b>14 h</b> Point avec Sophie</div>
          </div>
        </Entrance>
      </Entrance>
      <Entrance className="landing-story-tile landing-story-profile">
        <div className="landing-story-tile-copy">
          <span className="landing-story-label"><Icon.User /> Préférences</span>
          <h3>À votre manière.</h3>
          <p>Donnez-lui un prénom, précisez vos horaires et choisissez le ton qui vous ressemble.</p>
        </div>
        <Entrance className="landing-story-preferences" decorative>
          <span><Icon.Check /> Pro avec mes clients</span><span><Icon.Check /> Concis avec moi</span><span><Icon.Check /> Rendez-vous après 9 h</span>
        </Entrance>
      </Entrance>
      <Entrance className="landing-story-tile landing-story-rules">
        <div className="landing-story-tile-copy">
          <span className="landing-story-label"><Icon.Shield /> Autorisations</span>
          <h3>Vous gardez le dernier mot.</h3>
          <p>Validez les actions importantes et choisissez les règles pour automatiser celles qui se répètent.</p>
        </div>
        <Entrance className="landing-story-rules-card" decorative>
          <span><Icon.Edit /> Préparer le brouillon <b>Autorisé</b></span>
          <span><Icon.Send /> Envoyer la réponse <b>À valider</b></span>
        </Entrance>
      </Entrance>
    </div>
  </section>;
}

function serviceLabel(availability?: boolean) {
  if (availability === undefined) return "Selon activation";
  return availability ? "Disponible" : "À activer";
}

function Connections({ services, isSignedIn }: { services?: Services; isSignedIn: boolean }) {
  const connections = [
    { name: "Gmail et Google Agenda", detail: "Messages, brouillons et rendez-vous.", color: "google", mark: "G", label: serviceLabel(services?.google) },
    { name: "Outlook et Calendrier Microsoft", detail: "Votre messagerie et votre agenda pro.", color: "microsoft", mark: "O", label: serviceLabel(services?.microsoft) },
    { name: "Hostinger, iCloud et Yahoo", detail: "D’autres boîtes et agendas compatibles.", color: "mail", mark: <Icon.Mail />, label: "Selon le compte" },
    { name: "HubSpot, Notion, Make et plus", detail: "Fiches clients, tâches et automatisations selon le connecteur.", color: "apps", mark: <Icon.Grid />, label: "Selon le connecteur" },
  ];
  return <section id="integrations" className="landing-story-section landing-story-connections" aria-labelledby="landing-integrations-title">
    <Entrance className="landing-story-heading">
      <h2 id="landing-integrations-title">Vos outils, <em>enfin réunis.</em></h2>
      <p>Ajoutez les connexions qui vous servent et choisissez les accès à partager.</p>
      {isSignedIn && <Link className="landing-story-text-link" to="/integrations">Voir les intégrations <span aria-hidden="true">↗</span></Link>}
    </Entrance>
    <Entrance className="landing-story-connect-list">
      {connections.map(({ name, detail, color, mark, label }) => <div className="landing-story-connect-row" key={name}>
        <span aria-hidden="true" className={`landing-story-app-mark landing-story-app-${color}`}>{mark}</span>
        <div><h3>{name}</h3><p>{detail}</p></div>
        <small data-ready={label === "Disponible" ? "true" : undefined}>{label}</small>
      </div>)}
    </Entrance>
  </section>;
}

function Pricing({ billingEnabled, isSignedIn }: { billingEnabled: boolean; isSignedIn: boolean }) {
  const section = useRef<HTMLElement>(null);
  const reducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: section, offset: ["start end", "end start"] });
  const light = useTransform(scrollYProgress, [0, 1], [-54, 54]);
  return <section ref={section} id="tarifs" className="landing-story-pricing" aria-labelledby="landing-pricing-title">
    <motion.div aria-hidden="true" className="landing-story-pricing-light" style={{ y: reducedMotion ? 0 : light }} />
    <div className="landing-story-section">
      <Entrance className="landing-story-heading landing-story-center">
        <h2 id="landing-pricing-title">Une offre <em>à votre rythme.</em></h2>
        <p>{billingEnabled ? "Trois offres mensuelles. La création de compte est gratuite." : "Trois offres prévues au lancement. Créez votre compte gratuitement, sans carte."}</p>
      </Entrance>
      <div className="landing-story-plans">
        {OFFERS.map((plan) => <Entrance key={plan.id} className={`landing-story-plan landing-story-plan-${plan.id}`}>
          <div className="landing-story-plan-intro"><h3>{plan.name}</h3><p>{plan.description}</p></div>
          <div className="landing-story-price"><strong>{plan.euros} €</strong> <span>/ mois</span></div>
          <p className="landing-story-plan-unit">par utilisateur{!billingEnabled && " · tarif prévu"}</p>
          <Link className="landing-story-plan-link" to={isSignedIn ? "/abonnement" : `/inscription?offre=${plan.id}`}>{billingEnabled ? "Choisir" : "Découvrir"} {plan.name}<span aria-hidden="true">↗</span></Link>
          <ul>{plan.features.map((feature) => <li key={feature}><Icon.Check /><span>{feature}</span></li>)}</ul>
        </Entrance>)}
      </div>
      <p className="landing-story-price-note">Les quotas sont mensuels. Les fonctionnalités liées à vos outils dépendent des services activés.</p>
    </div>
  </section>;
}

function Reassurance() {
  return <section id="confidentialite" className="landing-story-section landing-story-trust" aria-labelledby="landing-trust-title">
    <Entrance className="landing-story-heading">
      <span className="landing-story-trust-icon" aria-hidden="true"><Icon.Shield width={26} height={26} /></span>
      <h2 id="landing-trust-title">Votre espace, <em>vos choix.</em></h2>
    </Entrance>
    <Entrance className="landing-story-trust-grid">
      <div><h3>Des accès à votre main</h3><p>Vous pouvez retirer une connexion depuis les réglages.</p></div>
      <div><h3>Des préférences modifiables</h3><p>Ajustez ou effacez ce que l’assistant retient.</p></div>
      <div><h3>Des données exportables</h3><p>Exportez vos données ou supprimez votre compte.</p></div>
    </Entrance>
  </section>;
}

function Questions() {
  return <section id="faq" className="landing-story-section landing-story-faq" aria-labelledby="landing-faq-title">
    <Entrance className="landing-story-heading">
      <h2 id="landing-faq-title">Vous vous <em>demandez…</em></h2>
    </Entrance>
    <Entrance className="landing-story-faq-list">
      {faq.map(({ question, answer }) => <details key={question}>
        <summary>{question}<span aria-hidden="true">+</span></summary>
        <p>{answer}</p>
      </details>)}
    </Entrance>
  </section>;
}

export function LandingSections({ billingEnabled, isSignedIn, services }: LandingSectionsProps) {
  return <div id="disponibilite" className="landing-story">
    <Features />
    <Connections services={services} isSignedIn={isSignedIn} />
    <Pricing billingEnabled={billingEnabled} isSignedIn={isSignedIn} />
    <Reassurance />
    <Questions />
  </div>;
}
