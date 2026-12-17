// The current time, for code whose answer depends on it, such as whether an
// invite has expired. Tests replace clock.now with a fixed time:
//
//   jest.spyOn(clock, "now").mockReturnValue(new Date("2027-01-01T09:00:00Z"));
//
// so they give the same result whenever they run.
export const clock = {
  now: (): Date => new Date(),
};
