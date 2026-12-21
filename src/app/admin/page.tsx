import Header from "@/components/header";
import { AdminLogin, SignOutButton } from "@/components/account-forms";
import AdminDashboard from "@/components/admin-dashboard";
import { listCards } from "@/lib/accounts";
import { getDb } from "@/lib/db";
import { publicOrigin } from "@/lib/security";
import { adminSession } from "@/lib/server";

export const metadata = {
  title: "Card admin — Patch People",
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  const session = await adminSession();
  return (
    <div className="page-shell">
      <Header>
        {session && <SignOutButton endpoint="/admin/api/logout" />}
      </Header>
      <main id="main" className={session ? "studio-main" : "account-page"}>
        {session ? (
          <AdminDashboard
            initialCards={await listCards(await getDb())}
            origin={publicOrigin()}
          />
        ) : (
          <AdminLogin />
        )}
      </main>
    </div>
  );
}
