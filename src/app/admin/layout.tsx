"use client";

import { AdminOnly } from "@/components/admin/AdminOnly";
import { AuthGate, Loading, useLoad, useSession } from "@/lib/session";

/** 管理者だけが見られるか確認する（保存などは DB 関数の側でも管理者かどうかを確認している） */
function AdminGate({ children }: { children: React.ReactNode }) {
  const { user } = useSession();
  const { data: isAdmin } = useLoad(async (supabase) => {
    const { data } = await supabase.from("profiles").select("is_admin").eq("id", user.id).maybeSingle();
    return !!data?.is_admin && !user.is_anonymous;
  });
  if (isAdmin === undefined) return <Loading />;
  if (!isAdmin) return <AdminOnly />;
  return <>{children}</>;
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGate>
      <AdminGate>{children}</AdminGate>
    </AuthGate>
  );
}
