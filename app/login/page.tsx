"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthForms, Loading } from "@/components/forms";
import { useAuth } from "@/lib/hooks";

function LoginInner() {
  const router = useRouter();
  const params = useSearchParams();
  const raw = params.get("next") || "/";
  const next = raw.startsWith("/") && !raw.startsWith("//") ? raw : "/";
  const { user, loading } = useAuth();
  useEffect(() => {
    if (!loading && user) router.replace(next);
  }, [user, loading, next, router]);
  if (loading || user) return <Loading />;
  return (
    <div style={{ maxWidth: 420, margin: "0 auto" }}>
      <h1>Entra a la pichanga</h1>
      <p className="muted">Crea tu cuenta en 10 segundos. Después solo confirmas con un toque.</p>
      <AuthForms onDone={() => router.replace(next)} />
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<Loading />}>
      <LoginInner />
    </Suspense>
  );
}
