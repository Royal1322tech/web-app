import { apiAuthEnabled } from "@/features/auth/auth-config";
import { ForgotPasswordForm } from "@/features/auth/recovery/components/forgot-password-form";
import { LiveForgotPasswordForm } from "@/features/auth/recovery/components/live-forgot-password-form";
export default function Page() {
  return apiAuthEnabled ? <LiveForgotPasswordForm /> : <ForgotPasswordForm />;
}
