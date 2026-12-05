"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { Loading } from "@/components/forms";
import { ProfileForm } from "@/components/ProfileForm";
import { DeviceSettings } from "@/components/AppNudges";
import { useAuth } from "@/lib/hooks";

export default function ProfilePage() {
  const router = useRouter();
  const { user, profile, loading } = useAuth();
  if (loading) return <Loading />;
  if (!user || !profile) {
    router.replace("/login?next=/perfil");
    return <Loading />;
  }
  return (
    <div style={{ maxWidth: 480, margin: "0 auto" }}>
      <div className="muted small" style={{ marginTop: 18 }}>
        <Link href="/">← Inicio</Link>
      </div>
      <h1>Mi perfil</h1>
      <p className="muted small">{user.email}</p>
      <ProfileForm submitLabel="Guardar cambios" />
      <DeviceSettings />
      <button className="btn btn-danger btn-block" style={{ marginTop: 28 }} onClick={() => signOut(auth).then(() => router.replace("/"))}>
        Cerrar sesión
      </button>
    </div>
  );
}
