export const authUrl = process.env.AUTH_URL;
export const authPublishableKey = process.env.AUTH_PUBLISHABLE_KEY;

export function authHeaders(includeJson = true) {
  if (!authUrl || !authPublishableKey) {
    throw new Error("CloudHike Auth environment variables are not configured.");
  }

  return {
    ...(includeJson ? { "content-type": "application/json" } : {}),
    "x-api-key": authPublishableKey,
  };
}

export async function getCloudHikeSession(token: string) {
  if (!authUrl) return null;

  const response = await fetch(`${authUrl}/get-session`, {
    cache: "no-store",
    headers: {
      "x-api-key": authPublishableKey!,
      authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) return null;
  return response.json();
}
