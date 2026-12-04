import {
  pgTable,
  text,
  serial,
  timestamp,
  real,
  integer,
  index,
  uniqueIndex,
  jsonb,
} from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { servicesBookingsTable } from "./services";

/**
 * Flexa Services SAFETY — dual PINs, alerts, incidents, trusted contacts,
 * live location consent sessions, and safety audit logs.
 */

/** Dual PINs for in-person bookings (start + end). Clear PINs are never stored. */
export const servicesBookingPinsTable = pgTable("services_booking_pins", {
  id: serial("id").primaryKey(),
  bookingId: integer("booking_id").notNull().references(() => servicesBookingsTable.id, { onDelete: "cascade" }),
  /** start | end */
  pinType: text("pin_type").notNull(),
  pinHash: text("pin_hash").notNull(),
  salt: text("salt").notNull(),
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(5),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  usedBy: integer("used_by").references(() => usersTable.id),
  invalidatedAt: timestamp("invalidated_at", { withTimezone: true }),
  recoveryRequestedAt: timestamp("recovery_requested_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  bookingTypeUniq: uniqueIndex("services_booking_pins_booking_type_uniq").on(t.bookingId, t.pinType),
  bookingIdx: index("services_booking_pins_booking_idx").on(t.bookingId),
}));

export const servicesSafetyAlertsTable = pgTable("services_safety_alerts", {
  id: serial("id").primaryKey(),
  bookingId: integer("booking_id").references(() => servicesBookingsTable.id, { onDelete: "set null" }),
  /** overdue | no_show | long_running | pin_recovery | incident | emergency | other */
  type: text("type").notNull(),
  /** low | medium | high | critical */
  severity: text("severity").notNull().default("medium"),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  /** open | acknowledged | investigating | escalated | resolved */
  status: text("status").notNull().default("open"),
  assignedTo: integer("assigned_to").references(() => usersTable.id),
  acknowledgedBy: integer("acknowledged_by").references(() => usersTable.id),
  acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
  resolvedBy: integer("resolved_by").references(() => usersTable.id),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  bookingIdx: index("services_safety_alerts_booking_idx").on(t.bookingId),
  statusIdx: index("services_safety_alerts_status_idx").on(t.status),
  typeIdx: index("services_safety_alerts_type_idx").on(t.type),
  severityIdx: index("services_safety_alerts_severity_idx").on(t.severity),
}));

export const servicesIncidentsTable = pgTable("services_incidents", {
  id: serial("id").primaryKey(),
  bookingId: integer("booking_id").references(() => servicesBookingsTable.id, { onDelete: "set null" }),
  reporterId: integer("reporter_id").notNull().references(() => usersTable.id),
  /** customer | professional | staff */
  reporterRole: text("reporter_role").notNull(),
  type: text("type").notNull(),
  /** low | medium | high | critical */
  severity: text("severity").notNull().default("medium"),
  description: text("description").notNull().default(""),
  /** open | acknowledged | investigating | escalated | resolved | dismissed */
  status: text("status").notNull().default("open"),
  assignedTo: integer("assigned_to").references(() => usersTable.id),
  resolution: text("resolution"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
}, (t) => ({
  bookingIdx: index("services_incidents_booking_idx").on(t.bookingId),
  statusIdx: index("services_incidents_status_idx").on(t.status),
  reporterIdx: index("services_incidents_reporter_idx").on(t.reporterId),
}));

export const servicesTrustedContactsTable = pgTable("services_trusted_contacts", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  phone: text("phone"),
  email: text("email"),
  relationship: text("relationship").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  userIdx: index("services_trusted_contacts_user_idx").on(t.userId),
}));

/** Active only during an in-progress service when the user consents. */
export const servicesLiveLocationSessionsTable = pgTable("services_live_location_sessions", {
  id: serial("id").primaryKey(),
  bookingId: integer("booking_id").notNull().references(() => servicesBookingsTable.id, { onDelete: "cascade" }),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  consentAt: timestamp("consent_at", { withTimezone: true }).notNull().defaultNow(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
  lastLat: real("last_lat"),
  lastLng: real("last_lng"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  bookingUserUniq: uniqueIndex("services_live_loc_booking_user_uniq").on(t.bookingId, t.userId),
  bookingIdx: index("services_live_loc_booking_idx").on(t.bookingId),
  userIdx: index("services_live_loc_user_idx").on(t.userId),
}));

export const servicesSafetyAuditLogsTable = pgTable("services_safety_audit_logs", {
  id: serial("id").primaryKey(),
  actorId: integer("actor_id").references(() => usersTable.id),
  action: text("action").notNull(),
  entityType: text("entity_type"),
  entityId: integer("entity_id"),
  meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  actorIdx: index("services_safety_audit_actor_idx").on(t.actorId),
  actionIdx: index("services_safety_audit_action_idx").on(t.action),
  entityIdx: index("services_safety_audit_entity_idx").on(t.entityType, t.entityId),
}));
