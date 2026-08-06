import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { SignupScreen } from "@/components/auth/SignupScreen";
import { AuthProvider, useAuth } from "@/lib/auth/auth-store";

export const Route = createFileRoute("/signup")({
  head: () => ({
    meta: [
      { title: "Sign up — nextTsarabaSheets" },
      {
        name: "description",
        content: "Create an account to open the workbook.",
      },
      { property: "og:title", content: "Sign up — nextTsarabaSheets" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: SignupRoute,
});

function Shell() {
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (currentUser) navigate({ to: "/" });
  }, [currentUser, navigate]);
  if (currentUser) return null;
  return <SignupScreen />;
}

function SignupRoute() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}
