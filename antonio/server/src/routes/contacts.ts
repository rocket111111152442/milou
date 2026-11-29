import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { actorOf } from "../app.js";
import { createContact, deleteContact, getContact, listContacts, updateContact } from "../contacts/service.js";

const field = z.string().trim().max(500).nullable().optional();

export async function contactRoutes(app: FastifyInstance) {
  app.get("/api/contacts", async (req) => {
    const { q } = z.object({ q: z.string().max(100).optional() }).parse(req.query);
    return { contacts: await listContacts(actorOf(req), q) };
  });
  app.get("/api/contacts/:id", async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    return getContact(actorOf(req), id);
  });
  app.post("/api/contacts", async (req) => {
    const body = z.object({ email: z.string().trim().email().max(200), name: field, company: field, phone: field, address: field, notes: z.string().max(4000).nullable().optional() }).parse(req.body);
    return createContact(actorOf(req), body);
  });
  app.patch("/api/contacts/:id", async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const patch = z.object({ name: field, company: field, phone: field, address: field, notes: z.string().max(4000).nullable().optional() }).strict().parse(req.body);
    return updateContact(actorOf(req), id, patch);
  });
  app.delete("/api/contacts/:id", async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    return deleteContact(actorOf(req), id);
  });
}
