"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loading } from "@/components/forms";
import { ProfileForm } from "@/components/ProfileForm";
import { useAuth } from "@/lib/hooks";

function Welcome() {
  const router = useRouter();
  const raw = useSearchParams().get("next") || "/";
  const next = raw.startsWith("/") && !raw.startsWith("//") && raw !== "/bienvenida" ? raw : "/";
  const { user, profile, loading } = useAuth();
  if (loading) return <Loading />;
  if (!user || !profile) {
    router.replace("/login");
    return <Loading />;
  }
  return (
    <div style={{ maxWidth: 480, margin: "0 auto" }}>
      <div className="kicker" style={{ marginTop: 26 }}>Paso 1 de 1</div>
      <h1 style={{ marginTop: 6 }}>Elige tu apodo</h1>
      <p className="muted">Es el nombre que verán tus compañeros en la lista y en la cancha. Lo puedes cambiar después en tu perfil.</p>
      <ProfileForm submitLabel="Entrar a la cancha" onSaved={() => router.replace(next)} />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <Welcome />
    </Suspense>
  );
}
