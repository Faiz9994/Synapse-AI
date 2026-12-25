import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users, type User } from "@/db/schema";
import { getSessionToken } from "@/lib/auth-cookie";
import { getCloudHikeSession } from "@/lib/cloudhike-auth";

export async function getAuthenticatedUser(): Promise<{
  user: User;
  authUser: { email?: string; name?: string };
} | null> {
  const token = await getSessionToken();
  if (!token) return null;
  const session = await getCloudHikeSession(token);
  const authUser = session?.user ?? session?.session?.user;
  if (!authUser?.email) return null;
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, String(authUser.email).toLowerCase()))
    .limit(1);
  if (!user) return null;
  return { user, authUser };
}
