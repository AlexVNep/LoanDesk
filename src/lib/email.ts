import { z } from "zod";

// An email address as the app stores it: trimmed, lowercased and checked.
// Sign-up and invites both use this one definition, so an invite's email
// always matches the account its invitee signs up with.
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address."));
