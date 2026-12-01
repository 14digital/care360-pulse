import { redirect } from "next/navigation";
import { Settings, ShieldCheck } from "lucide-react";
import { auth } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import { PageHeader } from "@/components/admin/ui";
import { SettingsForm } from "./SettingsForm";

export default async function SettingsPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const user = await queryOne<{ care360UserId: string | null }>(
    `SELECT "care360UserId" FROM "User" WHERE "id" = $1`,
    [session.user.id]
  );
  const managedByCare360 = !!user?.care360UserId;

  return (
    <div className="sales-page" style={{ maxWidth: 620 }}>
      <PageHeader
        eyebrow={<><Settings size={13} /> Account</>}
        title="Settings"
        subtitle="Manage how you sign in to Pulse"
      />

      {managedByCare360 ? (
        <div className="card animate-fade-in" style={{ padding: 22 }}>
          <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
            <span className="stat-icon" style={{ width: 42, height: 42, borderRadius: 12, background: "var(--gradient-accent)", flexShrink: 0 }}>
              <ShieldCheck size={20} />
            </span>
            <div>
              <div className="card-title">Signed in with Care360</div>
              <p style={{ fontSize: 14, color: "var(--text-secondary)", marginTop: 6, lineHeight: 1.6 }}>
                You use your Care360 email and password to sign in to Pulse, or the WhatsApp button in
                Care360. To change your password, change it in Care360.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <SettingsForm />
      )}
    </div>
  );
}
