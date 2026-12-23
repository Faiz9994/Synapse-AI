import { AuthForm } from "@/components/auth/auth-form";

export default function SignUpPage() {
  return <AuthForm mode="sign-up" authUrl={process.env.AUTH_URL ?? ""} appUrl={process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"} />;
}
