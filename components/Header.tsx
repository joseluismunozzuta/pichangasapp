"use client";

import Link from "next/link";
import { signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { useAuth } from "@/lib/hooks";
import { displayName } from "@/lib/data";

export function Header() {
  const { user, loading } = useAuth();
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link href="/" className="brand">
          <span className="brand-ball">⚽</span> Pichanga
        </Link>
        {loading ? null : user ? (
          <div className="row">
            <span className="muted small">{displayName(user)}</span>
            <button className="btn btn-ghost btn-sm" onClick={() => signOut(auth).then(() => (location.href = "/"))}>
              Salir
            </button>
          </div>
        ) : (
          <Link href="/login" className="btn btn-sm">Entrar</Link>
        )}
      </div>
    </header>
  );
}
