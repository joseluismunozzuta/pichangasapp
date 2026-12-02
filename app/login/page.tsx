"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { GoogleLogin, Loading } from "@/components/forms";
import { Logo } from "@/components/ui";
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
    <div className="center" style={{ maxWidth: 420, margin: "0 auto", paddingTop: 40 }}>
      <Logo size={112} variant="escudo" />
      <h1 style={{ fontSize: 48, marginTop: 18 }}>
        Pichangas
        <br />
        PUCP
      </h1>
      <p className="muted" style={{ fontSize: 17, margin: "10px 0 26px" }}>
        Los cupos vuelan. Asegura el tuyo con un toque, elige tu puesto en la cancha y pelea por el MVP de la fecha.
      </p>
      <GoogleLogin onDone={() => {}} />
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
