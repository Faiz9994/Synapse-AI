import { AuthForm } from "@/components/auth/auth-form";

export default function SignInPage() {
  return <AuthForm mode="sign-in" authUrl={process.env.AUTH_URL ?? ""} appUrl={process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"} />;
}
