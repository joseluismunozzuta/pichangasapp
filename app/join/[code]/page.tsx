"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/hooks";
import { joinGroup, lookupCode } from "@/lib/data";
import { Loading, useAction } from "@/components/forms";
import { Crest } from "@/components/ui";

export default function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = use(params);
  const code = raw.toUpperCase();
  const next = useSearchParams().get("next") || "";
  const router = useRouter();
  const { user, profile, loading } = useAuth();
  const [info, setInfo] = useState<{ groupId: string; name: string } | null | undefined>(undefined);
  const join = useAction();

  useEffect(() => {
    lookupCode(code).then(setInfo, () => setInfo(null));
  }, [code]);

  if (loading || info === undefined) return <Loading />;
  if (!info) return <div className="card" style={{ marginTop: 24 }}>Este link de invitación no es válido.</div>;
  const self = `/join/${code}${next ? `?next=${encodeURIComponent(next)}` : ""}`;

  return (
    <div style={{ maxWidth: 440, margin: "0 auto", textAlign: "center" }}>
      <div style={{ marginTop: 36 }}>
        <Crest name={info.name} size={84} />
      </div>
      <div className="kicker" style={{ marginTop: 14 }}>Te invitaron a</div>
      <h1 style={{ marginTop: 4 }}>{info.name}</h1>
      <p className="muted">Únete para ver y confirmar las pichangas del grupo.</p>
      {user ? (
        <>
          <button
            className="btn btn-primary btn-lg btn-block"
            disabled={join.busy || !profile?.nickname}
            onClick={() =>
              join.run(async () => {
                const gid = await joinGroup(user, profile!, code);
                router.replace(next.startsWith("/") ? next : `/groups/${gid}`);
              })
            }
          >
            {join.busy ? "…" : "Unirme al grupo"}
          </button>
          {join.error && <p className="error">{join.error}</p>}
        </>
      ) : (
        <Link className="btn btn-primary btn-lg btn-block" href={`/login?next=${encodeURIComponent(self)}`}>
          Entrar con Google y unirme
        </Link>
      )}
    </div>
  );
}
