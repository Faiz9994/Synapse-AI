import { cookies } from "next/headers";

export const sessionCookieName = "cloudhike_session";

export async function getSessionToken() {
  return (await cookies()).get(sessionCookieName)?.value;
}
