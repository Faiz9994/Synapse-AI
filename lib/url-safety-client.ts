/** Browser-safe protocol validation for URLs rendered as links or media. */
export function isSafeHttpUrl(raw: string) {
  try {
    const url = new URL(raw);
    return (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password;
  } catch {
    return false;
  }
}
