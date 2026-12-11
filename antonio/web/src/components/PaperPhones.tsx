import { useId, useState, type ReactNode } from "react";
import { Icon } from "./Icons";
import "../paper-phones.css";

export type PaperPhoneKind = "mail" | "agenda" | "notes";

export interface PaperPhoneNote {
  id: string;
  from: string;
  detail: string;
  tone: string;
  meta: string;
}

export interface PaperPhoneGroup {
  kind: PaperPhoneKind;
  title: string;
  notes: readonly PaperPhoneNote[];
}

interface PaperPhonesProps {
  groups: readonly PaperPhoneGroup[];
  attachSlot: (id: string, node: HTMLDivElement | null) => void;
  attachMobileTarget: (kind: PaperPhoneKind, node: HTMLButtonElement | null) => void;
  interactive: boolean;
}

interface PhoneContentsProps {
  notes: readonly PaperPhoneNote[];
  attachSlot: PaperPhonesProps["attachSlot"];
}

const phoneLabels = {
  mail: { glyph: Icon.Inbox, name: "Boîte de réception", tab: "Messages" },
  agenda: { glyph: Icon.Calendar, name: "Agenda", tab: "Agenda" },
  notes: { glyph: Icon.Template, name: "Bloc-notes", tab: "Bloc-notes" },
};

const week = [
  { day: "Lun.", date: 16 },
  { day: "Mar.", date: 17 },
  { day: "Mer.", date: 18 },
  { day: "Jeu.", date: 19 },
  { day: "Ven.", date: 20 },
] as const;

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");
}

function PhoneStatusBar() {
  return <div className="paper-phone-status" aria-hidden="true">
    <span>9:41</span>
    <i className="paper-phone-island" />
    <span className="paper-phone-indicators">
      <i className="paper-phone-signal" />
      <i className="paper-phone-wifi" />
      <i className="paper-phone-battery" />
    </span>
  </div>;
}

function PhoneSlot({ note, attachSlot, children }: {
  note: PaperPhoneNote;
  attachSlot: PaperPhonesProps["attachSlot"];
  children: ReactNode;
}) {
  return <div ref={(node) => attachSlot(note.id, node)} className={`paper-slot paper-phone-slot paper-tone-${note.tone}`}>
    {children}
  </div>;
}

function Inbox({ notes, attachSlot }: PhoneContentsProps) {
  return <>
    <div className="paper-phone-mail-filters">
      <span>Tous les messages</span>
      <span><i aria-hidden="true" />Non lus</span>
    </div>
    <ul className="paper-phone-rows paper-phone-inbox" aria-label="Messages">
      {notes.map((note, index) => <li key={note.id}>
        <PhoneSlot note={note} attachSlot={attachSlot}>
          <span className="paper-phone-avatar" aria-hidden="true">{initials(note.from)}</span>
          <div className="paper-phone-row-copy">
            <strong>{note.from}</strong>
            <span>{note.detail}</span>
          </div>
          {note.meta && <span className="paper-phone-msg-time">{note.meta}</span>}
          {index < 3 && <span className="paper-phone-unread" aria-label="Non lu" />}
        </PhoneSlot>
      </li>)}
    </ul>
  </>;
}

function Agenda({ notes, attachSlot }: PhoneContentsProps) {
  return <>
    <div className="paper-phone-week" aria-label="Semaine du 16 au 20">
      {week.map(({ day, date }) => <div key={date} aria-current={date === 19 ? "date" : undefined}>
        <span>{day}</span><b>{date}</b>
      </div>)}
    </div>
    <ol className="paper-phone-rows paper-phone-timeline" aria-label="Rendez-vous">
      {notes.map((note) => <li key={note.id}>
        <span className="paper-phone-event-time">{note.meta}</span>
        <PhoneSlot note={note} attachSlot={attachSlot}>
          <div className="paper-phone-event-copy">
            <strong>{note.detail}</strong>
            <span>{note.from}</span>
          </div>
        </PhoneSlot>
      </li>)}
    </ol>
  </>;
}

function Notepad({ notes, attachSlot }: PhoneContentsProps) {
  return <>
    <div className="paper-phone-note-heading">
      <span>À faire</span>
      <span>{notes.length} tâches</span>
    </div>
    <ul className="paper-phone-rows paper-phone-notepad" aria-label="Liste des tâches">
      {notes.map((note) => <li key={note.id}>
        <PhoneSlot note={note} attachSlot={attachSlot}>
          <i className="paper-phone-note-check" aria-hidden="true" />
          <div className="paper-phone-row-copy">
            <strong>{note.detail}</strong>
            <span>{note.from}</span>
          </div>
          {note.meta && <span className="paper-phone-note-date">{note.meta}</span>}
        </PhoneSlot>
      </li>)}
    </ul>
  </>;
}

const appContents = { mail: Inbox, agenda: Agenda, notes: Notepad };

export function PaperPhones({ groups, attachSlot, attachMobileTarget, interactive }: PaperPhonesProps) {
  const [selected, setSelected] = useState<PaperPhoneKind>("mail");
  const groupId = useId();

  return <div className="paper-phones">
    <div className="paper-phones-devices">
      {groups.map(({ kind, notes }) => {
        const { glyph: Glyph, name } = phoneLabels[kind];
        const Contents = appContents[kind];
        return <section key={kind} id={`${groupId}-${kind}`} aria-label={name}
          className={`paper-phone paper-phone-${kind}`} data-paper-active={selected === kind}>
          <div className="paper-phone-screen">
            <PhoneStatusBar />
            <header className="paper-phone-app-heading">
              <div className="paper-phone-app-icon"><Glyph width={17} height={17} /></div>
              <h3>{name}</h3>
              <span className="paper-phone-ready" aria-hidden="true"><Icon.Check width={13} height={13} /></span>
            </header>
            <Contents notes={notes} attachSlot={attachSlot} />
            <div className="paper-phone-home" aria-hidden="true" />
          </div>
        </section>;
      })}
    </div>
    <nav className="paper-phone-switch" aria-label="Choisir une application">
      {groups.map(({ kind }) => {
        const { glyph: Glyph, tab } = phoneLabels[kind];
        return <button key={kind} type="button" aria-pressed={selected === kind} aria-controls={`${groupId}-${kind}`}
          disabled={!interactive} ref={(node) => attachMobileTarget(kind, node)}
          onClick={() => setSelected(kind)}><Glyph width={15} height={15} /><span>{tab}</span></button>;
      })}
    </nav>
  </div>;
}
