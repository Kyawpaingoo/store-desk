import { expect, test } from "vitest";
import { nextStepText } from "./next-step";

const submitted = { status: "submitted" } as const;

test("a manager who created the order reads why there is no approve button", () => {
  expect(
    nextStepText({ ...submitted, actions: [] }, { isManager: true, isCreator: true }),
  ).toBe("You created this order. Another manager must approve it.");
});

test("staff read that a manager must approve", () => {
  expect(
    nextStepText({ ...submitted, actions: [] }, { isManager: false, isCreator: true }),
  ).toBe("A manager must approve this order.");
});

test("the server decides who is asked to approve", () => {
  expect(
    nextStepText(
      { status: "submitted", actions: ["approve", "reject"] },
      { isManager: true, isCreator: false },
    ),
  ).toBe("Check the order, then approve or reject it.");
});
