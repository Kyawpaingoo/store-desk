import { auth } from "@/lib/auth";
import { createUser } from "@/lib/create-user";
import type { Role } from "@/db/generated/enums";

const PASSWORD = "correct horse battery";

/** Creates a user and signs in. The headers hold the session cookie. */
export async function signInAs(role: Role, name: string) {
  const email = `${name.toLowerCase().replaceAll(" ", "-")}@example.com`;
  await createUser({ email, name, role, password: PASSWORD });
  const { headers, response } = await auth.api.signInEmail({
    body: { email, password: PASSWORD },
    returnHeaders: true,
  });
  const cookie = headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  return {
    user: { id: response.user.id, role },
    headers: new Headers({ cookie }),
  };
}
