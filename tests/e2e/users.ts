export const staff = {
  email: "staff@example.com",
  name: "Sam Staff",
  role: "staff",
  password: "e2e staff password",
} as const;

export const manager = {
  email: "manager@example.com",
  name: "Mia Manager",
  role: "manager",
  password: "e2e manager password",
} as const;

/** An order needs a manager who did not create it. */
export const secondManager = {
  email: "second.manager@example.com",
  name: "Noah Manager",
  role: "manager",
  password: "e2e second manager password",
} as const;
