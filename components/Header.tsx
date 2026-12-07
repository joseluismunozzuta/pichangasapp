"use client";

import Link from "next/link";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/hooks";
import { Avatar, Logo } from "./ui";

export const APP_NAME = "Pichangas PUCP";

export function Header() {
  const { user, profile, loading } = useAuth();
  const path = usePathname();
  const router = useRouter();

  // Primer paso obligatorio: elegir apodo
  useEffect(() => {
    if (!loading && user && profile && !profile.nickname && path !== "/bienvenida") {
      router.replace(`/bienvenida?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`);
    }
  }, [loading, user, profile, path, router]);

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link href="/" className="brand" aria-label={APP_NAME}>
          <Logo size={30} />
          <span className="brand-name">
            Pichangas <span>PUCP</span>
          </span>
        </Link>
        {loading ? null : user ? (
          <Link href="/perfil" className="me-link" aria-label="Mi perfil">
            <span className="hide-sm">{profile?.nickname || ""}</span>
            <Avatar name={profile?.nickname || user.displayName || "?"} src={profile?.photoURL} size={34} />
          </Link>
        ) : (
          path !== "/login" && <Link href="/login" className="btn btn-primary btn-sm">Entrar</Link>
        )}
      </div>
    </header>
  );
}
