import { apiAuthEnabled } from "@/features/auth/auth-config";
import { LiveResetPasswordForm } from "@/features/auth/recovery/components/live-reset-password-form";
import { ResetPasswordForm } from "@/features/auth/recovery/components/reset-password-form";
export default function Page() {
  return apiAuthEnabled ? <LiveResetPasswordForm /> : <ResetPasswordForm />;
}
