import Header from "@/components/header";
import { OwnerLogin, SignOutButton } from "@/components/account-forms";
import ProfileEditor from "@/components/profile-editor";
import { findProfileByCard } from "@/lib/accounts";
import { getDb } from "@/lib/db";
import { ownerSession } from "@/lib/server";

export const metadata = {
  title: "Profile studio — Patch People",
  robots: { index: false, follow: false },
};

export default async function StudioPage() {
  const session = await ownerSession();
  const stored =
    session && (await findProfileByCard(await getDb(), session.cardId));
  return (
    <div className="page-shell">
      <Header>
        {stored && <SignOutButton endpoint="/studio/api/logout" />}
      </Header>
      <main id="main" className={stored ? "studio-main" : "account-page"}>
        {stored ? (
          <ProfileEditor
            initial={{
              profile: { ...stored.profile },
              customHtml: stored.customHtml,
              useCustomHtml: stored.useCustomHtml,
            }}
          />
        ) : (
          <OwnerLogin />
        )}
      </main>
    </div>
  );
}
