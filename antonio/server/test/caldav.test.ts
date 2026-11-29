import { afterAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db, schema, closeDb } from "../src/db/client.js";
import { accessTokenFor, connectCalendar, syncConnection } from "../src/connectors/service.js";
import { buildIcs, caldavAdapter, eventsFromIcs } from "../src/connectors/caldav/adapter.js";
import { makeUser } from "./helpers.js";

afterAll(async () => { await closeDb(); });

const ICS = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:t\r\nBEGIN:VEVENT\r\nUID:r1\r\nDTSTAMP:20261101T090000Z\r\nDTSTART:20261201T090000Z\r\nDTEND:20261201T100000Z\r\nRRULE:FREQ=WEEKLY;COUNT=4\r\nSUMMARY:Point équipe\r\nLOCATION:12 rue des Lilas\\, 69003 Lyon\r\nATTENDEE;CN=Alain;PARTSTAT=ACCEPTED:mailto:alain@x.fr\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";

describe("CalDAV : lecture et écriture iCalendar", () => {
  it("déplie les récurrences dans la fenêtre et lit les participants", () => {
    const evs = eventsFromIcs(ICS, "https://srv/cal/r1.ics", "https://srv/cal/", { from: new Date("2026-12-05T00:00:00Z"), to: new Date("2026-12-31T00:00:00Z") });
    expect(evs.map((e) => e.start.toISOString())).toEqual(["2026-12-08T09:00:00.000Z", "2026-12-15T09:00:00.000Z", "2026-12-22T09:00:00.000Z"]);
    expect(evs[0]).toMatchObject({ title: "Point équipe", location: "12 rue des Lilas, 69003 Lyon", recurring: true, attendees: [{ email: "alain@x.fr", name: "Alain", response: "accepted" }] });
  });
  it("échappe le texte du rendez-vous créé", () => {
    const ics = buildIcs("u1@waverti", { title: "Rdv; devis, cuisine", start: new Date("2026-12-02T10:00:00Z"), end: new Date("2026-12-02T11:00:00Z"), timezone: "Europe/Paris", attendees: [], location: null, description: "Ligne 1\nLigne 2", addOnlineMeeting: false }, "moi@x.fr");
    expect(ics).toContain("SUMMARY:Rdv\\; devis\\, cuisine");
    expect(ics).toContain("DESCRIPTION:Ligne 1\\nLigne 2");
    expect(eventsFromIcs(ics, "u", "c", { from: new Date("2026-12-01"), to: new Date("2026-12-03") })[0].title).toBe("Rdv; devis, cuisine");
  });
});

// Test de bout en bout contre un vrai serveur CalDAV (Radicale) : CALDAV_TEST_URL=http://127.0.0.1:5232/testuser/
describe.skipIf(!process.env.CALDAV_TEST_URL)("CalDAV : serveur réel", () => {
  it("connecte, synchronise, crée sans doublon, modifie et annule", async () => {
    const actor = await makeUser();
    await expect(connectCalendar(actor, { email: "testuser@exemple.fr", username: "testuser", password: "faux", preset: "custom", serverUrl: process.env.CALDAV_TEST_URL })).rejects.toMatchObject({ code: "calendar_refused" });
    const conn = await connectCalendar(actor, { email: "testuser@exemple.fr", username: "testuser", password: "testpass", preset: "custom", serverUrl: process.env.CALDAV_TEST_URL });
    expect(conn.capabilities).toEqual(["calendar.read", "calendar.write"]);
    await syncConnection(conn.id);
    const [fresh] = await db().select().from(schema.connections).where(eq(schema.connections.id, conn.id));
    expect(fresh.lastError).toBeNull();
    const password = await accessTokenFor(fresh);
    const at = Math.floor(Date.now() / 60_000) * 60_000 + 3 * 86400_000; // iCalendar : précision à la seconde
    const ev = { title: "Visite chantier Dubois", start: new Date(at), end: new Date(at + 3600_000), timezone: "Europe/Paris", attendees: [{ email: "alain@x.fr", name: "Alain Dubois" }], location: "12 rue des Lilas, 69003 Lyon", description: null, addOnlineMeeting: false };
    const created = await caldavAdapter.createEvent(fresh, password, ev, `test-${conn.id}`);
    const again = await caldavAdapter.createEvent(fresh, password, ev, `test-${conn.id}`);
    expect(again.providerEventId).toBe(created.providerEventId);
    await syncConnection(conn.id);
    const rows = await db().select().from(schema.events).where(and(eq(schema.events.connectionId, conn.id), eq(schema.events.providerEventId, created.providerEventId)));
    expect(rows).toHaveLength(1);
    expect(rows[0].location).toBe("12 rue des Lilas, 69003 Lyon");
    const busy = await caldavAdapter.freeBusy(fresh, password, new Date(), new Date(Date.now() + 7 * 86400_000), "Europe/Paris");
    expect(busy.some((b) => b.start.getTime() === ev.start.getTime())).toBe(true);
    const moved = await caldavAdapter.updateEvent(fresh, password, created.providerEventId, { title: "Visite chantier (déplacée)" });
    expect(moved.title).toBe("Visite chantier (déplacée)");
    await caldavAdapter.cancelEvent(fresh, password, created.providerEventId, true);
    await syncConnection(conn.id);
    expect(await db().select().from(schema.events).where(and(eq(schema.events.connectionId, conn.id), eq(schema.events.providerEventId, created.providerEventId)))).toHaveLength(0);
  });
});
