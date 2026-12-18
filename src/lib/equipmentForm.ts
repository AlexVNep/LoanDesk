import { z } from "zod";

// The rules for an item's name and description, written once. The create and
// edit actions check every form against them on the server. LD-07 checks the
// same form in the browser with this schema too, so this file must only
// import things that work in a browser: never Mongoose, a model or the
// session.

export const EQUIPMENT_NAME_MAX = 80;
export const EQUIPMENT_DESCRIPTION_MAX = 500;

export const equipmentFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required.")
    .max(
      EQUIPMENT_NAME_MAX,
      `Name can be at most ${EQUIPMENT_NAME_MAX} characters.`,
    ),
  description: z
    .string()
    .trim()
    .max(
      EQUIPMENT_DESCRIPTION_MAX,
      `Description can be at most ${EQUIPMENT_DESCRIPTION_MAX} characters.`,
    ),
});
