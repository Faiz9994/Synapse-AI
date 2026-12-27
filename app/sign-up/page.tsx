import { AuthForm } from "@/components/auth/auth-form";

export default function SignUpPage() {
  return <AuthForm mode="sign-up" authUrl={process.env.AUTH_URL ?? ""} />;
}
