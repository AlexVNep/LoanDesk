import mongoose from "mongoose";
import { z } from "zod";
import type { SessionUser } from "@/lib/auth";
import { findMembership } from "@/lib/groups";
import dbConnect from "@/lib/mongodb";
import { getSessionUser } from "@/lib/session";
import { AuditEvent, type Outcome } from "@/models/AuditEvent";
import type { Role } from "@/models/Membership";

// Every server action that changes data is built with groupAction() or
// userAction(). Each call:
//   1. checks who is signed in, from the session;
//   2. for a group action, checks they're a member with an allowed role;
//   3. validates the form against the action's Zod schema;
//   4. runs the action only if all of that passed;
//   5. writes exactly one audit event, whatever happened;
//   6. returns an ActionResult. It never throws.

// What the form gets back.
export type ActionResult<Data> =
  | { ok: true; data: Data }
  | {
      ok: false;
      // A short code such as NOT_MEMBER. The audit event's reason is the same.
      code: string;
      // Safe to show the user: never a stack trace or a database message.
      message: string;
      // For INVALID_INPUT: each field's messages, by field name.
      fieldErrors?: Partial<Record<string, string[]>>;
      // The text the form sent, so the form can show it again.
      values: Record<string, string>;
    };

// The thing an action worked on, for the audit event.
export type Target = { type: string; id: string };

// Throw this from an action when one of its own rules says no: "rejected"
// for a business rule, such as an overlapping booking, and "denied" for a
// permission that depends on the record, such as cancelling someone else's
// booking. The caller gets the code and the message.
export class Refused extends Error {
  readonly outcome: "denied" | "rejected";
  readonly code: string;

  constructor(outcome: "denied" | "rejected", code: string, message: string) {
    super(message);
    this.name = "Refused";
    this.outcome = outcome;
    this.code = code;
  }
}

// What a group action gets besides its input. The group and the role come
// from the database, after the membership check: query with group.id, never
// with an id from the form.
export type GroupContext = {
  user: SessionUser;
  group: { id: string; name: string };
  role: Role;
  setTarget: (type: string, id: string) => void;
};

// What an action that isn't in a group yet gets, such as creating one.
export type UserContext = {
  user: SessionUser;
  setTarget: (type: string, id: string) => void;
  setGroup: (id: string) => void;
};

const MESSAGES = {
  NOT_SIGNED_IN: "You're not signed in. Sign in and try again.",
  NOT_MEMBER: "This group doesn't exist, or you're not a member of it.",
  ROLE_NOT_ALLOWED: "Your role in this group doesn't allow that.",
  INVALID_INPUT: "Check the fields marked below.",
  INTERNAL_ERROR: "Something went wrong. Try again.",
};

// The audit event a call will write, filled in as the call goes along.
type Draft = {
  actor: string | null;
  group: string | null;
  target: Target | null;
};

// How a call ended: the outcome for the audit event, and what the caller
// will be told.
type Ending<Data> =
  | { outcome: "success"; data: Data }
  | {
      outcome: Exclude<Outcome, "success">;
      code: string;
      message: string;
      fieldErrors?: Partial<Record<string, string[]>>;
    };

function deny(
  code: "NOT_SIGNED_IN" | "NOT_MEMBER" | "ROLE_NOT_ALLOWED",
): Ending<never> {
  return { outcome: "denied", code, message: MESSAGES[code] };
}

function invalid(error: z.ZodError): Ending<never> {
  return {
    outcome: "rejected",
    code: "INVALID_INPUT",
    message: MESSAGES.INVALID_INPUT,
    fieldErrors: z.flattenError(error).fieldErrors,
  };
}

// An action for something inside a group. The form must send the group's id
// in a field named groupId. Only members with one of the 'roles' get to run it.
export function groupAction<Input, Data>(config: {
  name: string;
  roles: readonly Role[];
  schema: z.ZodType<Input>;
  run: (input: Input, context: GroupContext) => Promise<Data>;
}) {
  return async (_previous: ActionResult<Data> | null, formData: FormData) =>
    perform(config.name, formData, async (event) => {
      // The id comes from the form, so it's only a claim until the membership
      // check below. It goes in the audit event either way, if it's valid.
      const groupId = formData.get("groupId");
      if (
        typeof groupId === "string" &&
        mongoose.isObjectIdOrHexString(groupId)
      ) {
        event.group = groupId;
      }

      const user = await getSessionUser();
      if (!user) return deny("NOT_SIGNED_IN");
      event.actor = user.id;

      // The same check the group pages use, through requireMembership().
      const membership =
        typeof groupId === "string"
          ? await findMembership(user.id, groupId)
          : null;
      if (!membership) return deny("NOT_MEMBER");
      if (!config.roles.includes(membership.role))
        return deny("ROLE_NOT_ALLOWED");

      // Only now look at the rest of the input, so someone outside the group
      // learns nothing from the validation messages.
      const parsed = config.schema.safeParse(Object.fromEntries(formData));
      if (!parsed.success) return invalid(parsed.error);

      const data = await config.run(parsed.data, {
        user,
        group: membership.group,
        role: membership.role,
        setTarget: (type, id) => {
          event.target = { type, id };
        },
      });
      return { outcome: "success", data };
    });
}

// An action any signed-in user may run, outside any group.
export function userAction<Input, Data>(config: {
  name: string;
  schema: z.ZodType<Input>;
  run: (input: Input, context: UserContext) => Promise<Data>;
}) {
  return async (_previous: ActionResult<Data> | null, formData: FormData) =>
    perform(config.name, formData, async (event) => {
      const user = await getSessionUser();
      if (!user) return deny("NOT_SIGNED_IN");
      event.actor = user.id;

      const parsed = config.schema.safeParse(Object.fromEntries(formData));
      if (!parsed.success) return invalid(parsed.error);

      const data = await config.run(parsed.data, {
        user,
        setTarget: (type, id) => {
          event.target = { type, id };
        },
        setGroup: (id) => {
          event.group = id;
        },
      });
      return { outcome: "success", data };
    });
}

// Runs the checks and the action, records the one audit event and turns the
// ending into the caller's result. Nothing thrown gets past it.
async function perform<Data>(
  name: string,
  formData: FormData,
  steps: (event: Draft) => Promise<Ending<Data>>,
): Promise<ActionResult<Data>> {
  const event: Draft = { actor: null, group: null, target: null };

  let ending: Ending<Data>;
  try {
    await dbConnect();
    ending = await steps(event);
  } catch (error) {
    if (error instanceof Refused) {
      ending = {
        outcome: error.outcome,
        code: error.code,
        message: error.message,
      };
    } else {
      // Something unexpected. The details go to the server's log for us, and
      // the user gets a message that gives nothing away.
      console.error(`Action ${name} failed:`, error);
      ending = {
        outcome: "error",
        code: "INTERNAL_ERROR",
        message: MESSAGES.INTERNAL_ERROR,
      };
    }
  }

  await record(name, event, ending);

  if (ending.outcome === "success") {
    return { ok: true, data: ending.data };
  }
  return {
    ok: false,
    code: ending.code,
    message: ending.message,
    fieldErrors: ending.fieldErrors,
    values: textFields(formData),
  };
}

// Writes the call's audit event. If that fails, the result doesn't change:
// a successful action has already made its change, so reporting an error
// now would be untrue, and the user's retry would make the change twice.
// The failure goes to the server's log instead.
async function record<Data>(name: string, event: Draft, ending: Ending<Data>) {
  const reason = ending.outcome === "success" ? null : ending.code;
  try {
    await AuditEvent.create({
      ...event,
      action: name,
      outcome: ending.outcome,
      reason,
    });
  } catch (error) {
    console.error(
      `Couldn't write the audit event for ${name} (${ending.outcome}):`,
      error,
    );
  }
}

// The text fields the form sent, minus the ones Next.js adds for itself,
// whose names start with "$ACTION_".
function textFields(formData: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [field, value] of formData) {
    if (typeof value === "string" && !field.startsWith("$ACTION_")) {
      values[field] = value;
    }
  }
  return values;
}
