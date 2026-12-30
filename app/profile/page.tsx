"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { Car, ChevronRight, HardDrive, KeyRound, LogOut, Plug } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/PageHeader";
import { AppLoading, SetupNotice } from "@/components/SetupNotice";
import { DriveArchiveCard } from "@/components/expenses/DriveArchiveCard";
import { VehicleSettingsCard } from "@/components/VehicleSettingsCard";
import { ConnectorsCard, type Connector } from "@/components/ConnectorsCard";
import { GoogleSignInCard, type GoogleSignInStatus } from "@/components/GoogleSignInCard";
import { DetailHeader } from "@/components/health/primitives";
import { authedFetch } from "@/lib/apiClient";
import { cn } from "@/lib/cn";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { useAuthUser } from "@/lib/useAuthUser";
import { useDriveConnection } from "@/lib/useDriveConnection";
import versionData from "@/version.json";

type Section = "google" | "archive" | "connectors" | "car";

const TITLES: Record<Section, string> = {
  google: "Google sign-in",
  archive: "Receipt archive",
  connectors: "Bot connectors",
  car: "Car"
};

/**
 * Profile is a settings list, not a stack of cards.
 *
 * It was the account, the Drive archive, the car, the bot connectors and the
 * version, one card under another — so two kinds of "connection" sat either
 * side of the car and nothing said where one subject ended. Now the overview is
 * the account and one list; each row says how that subject stands right now
 * and opens it on its own screen, with a back arrow. Setup is rare, so it costs
 * a tap; the status is what a visit is for, so it is on the row.
 *
 * The open section lives in `?s=` so a provider's consent page, or Mileage's
 * "Edit car data" link, lands straight in the right place.
 */
export default function ProfilePage() {
  const { user, isAdmin, authLoading } = useAuthUser();
  const [section, setSection] = useState<Section | null>(null);
  const [nickname, setNickname] = useState("");
  const [pendingDriveCount, setPendingDriveCount] = useState(0);
  const [connectors, setConnectors] = useState<Connector[] | null>(null);
  const [googleSignIn, setGoogleSignIn] = useState<GoogleSignInStatus | "error" | null>(null);
  const [car, setCar] = useState<{ mpg: number | null; fuelPrice: number | null } | null>(null);
  const drive = useDriveConnection();

  // Where to open: ?s=…, a connector consent coming back, or the old #car-settings anchor.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const s = params.get("s");
    if (s === "google" || s === "archive" || s === "connectors" || s === "car") setSection(s);
    else if (params.get("connector") || params.get("status")) setSection("connectors");
    else if (window.location.hash === "#car-settings") setSection("car");
  }, []);

  const open = useCallback((next: Section | null) => {
    setSection(next);
    const url = next ? `/profile?s=${next}` : "/profile";
    window.history.replaceState(null, "", url);
    window.scrollTo(0, 0);
  }, []);

  const loadOverview = useCallback(async () => {
    if (!supabase || !user) return;
    const [receipts, profile, vehicle] = await Promise.all([
      supabase
        .from("receipts")
        .select("id", { count: "exact", head: true })
        .is("drive_file_id", null)
        .not("storage_path", "is", null),
      supabase.from("profiles").select("nickname").eq("id", user.id).maybeSingle(),
      supabase.from("vehicle_profiles").select("mpg, fuel_price").order("updated_at", { ascending: false }).limit(1)
    ]);
    setPendingDriveCount(receipts.count ?? 0);
    setNickname((profile.data as { nickname?: string } | null)?.nickname ?? "");
    const v = (vehicle.data as Array<{ mpg: number | null; fuel_price: number | null }> | null)?.[0];
    setCar(v ? { mpg: v.mpg != null ? Number(v.mpg) : null, fuelPrice: v.fuel_price != null ? Number(v.fuel_price) : null } : { mpg: null, fuelPrice: null });
    const [connectorList, google] = await Promise.all([
      authedFetch<{ connectors: Connector[] }>("/api/connectors").catch(() => null),
      authedFetch<GoogleSignInStatus>("/api/google/signin/link").catch(() => "error" as const)
    ]);
    setConnectors(connectorList?.connectors ?? []);
    setGoogleSignIn(google);
  }, [user]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  // Coming back to the overview should show what just changed inside a section.
  useEffect(() => {
    if (section === null) {
      loadOverview();
      drive.refresh();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section]);

  async function signOut() {
    await supabase?.auth.signOut();
    window.location.href = "/login";
  }

  if (!isSupabaseConfigured) return <SetupNotice />;
  if (authLoading || !user) return <AppLoading message="Checking your session..." />;

  if (section) {
    return (
      <AppShell user={user}>
        <DetailHeader title={TITLES[section]} onBack={() => open(null)} />
        {section === "google" ? <GoogleSignInCard /> : null}
        {section === "archive" ? <DriveArchiveCard pendingCount={pendingDriveCount} isAdmin={isAdmin} /> : null}
        {section === "connectors" ? <ConnectorsCard isAdmin={isAdmin} /> : null}
        {section === "car" ? <VehicleSettingsCard userId={user.id} showTitle={false} /> : null}
      </AppShell>
    );
  }

  const archiveStatus = archiveSummary(drive, pendingDriveCount);
  const connectorStatus = connectorSummary(connectors);
  const googleStatus = googleSignInSummary(googleSignIn);
  const carStatus = car
    ? car.mpg != null || car.fuelPrice != null
      ? [car.mpg != null ? `${car.mpg} mpg` : null, car.fuelPrice != null ? `$${car.fuelPrice.toFixed(2)} a gallon` : null]
          .filter(Boolean)
          .join(" · ")
      : { text: "Not set up yet", tone: "warn" as const }
    : null;

  // The nickname carries "(Admin)" for the owner labels elsewhere; here the chip says it.
  const displayName = (nickname || user.email?.split("@")[0] || "You").replace(/\s*\(admin\)\s*$/i, "");

  return (
    <AppShell user={user}>
      <PageHeader title="Profile" />
      <div className="space-y-4">
        <section className="flex items-center gap-3 rounded-[20px] border border-border bg-surface p-3.5 shadow-card">
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-accent-soft text-subhead font-semibold text-text-primary">
            {displayName[0]?.toUpperCase() ?? "S"}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-subhead font-semibold text-text-primary">{displayName}</div>
            <div className="truncate text-list text-text-secondary">{user.email}</div>
          </div>
          {isAdmin ? (
            <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-1 text-caption font-medium text-text-primary">
              Admin
            </span>
          ) : null}
        </section>

        <nav aria-label="Settings" className="overflow-hidden rounded-[20px] border border-border bg-surface shadow-card">
          <SettingsRow icon={KeyRound} title="Google sign-in" status={googleStatus} onClick={() => open("google")} />
          <SettingsRow
            icon={HardDrive}
            title="Receipt archive"
            status={archiveStatus}
            onClick={() => open("archive")}
          />
          <SettingsRow
            icon={Plug}
            title="Bot connectors"
            status={connectorStatus}
            onClick={() => open("connectors")}
          />
          {isAdmin ? (
            <SettingsRow icon={Car} title="Car" status={carStatus} onClick={() => open("car")} />
          ) : null}
        </nav>

        <div className="flex items-center justify-between gap-3 px-1">
          <div className="flex items-center gap-2 text-meta text-text-tertiary">
            <Image src="/Logo v2.png" alt="" width={20} height={20} className="h-5 w-5 object-contain" />
            Sviy Hub {versionData.version}
          </div>
          <button
            type="button"
            onClick={signOut}
            className="focus-ring inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-body font-medium text-danger transition-colors duration-200 ease-out hover:bg-danger-soft"
          >
            <LogOut size={16} strokeWidth={1.7} />
            Sign out
          </button>
        </div>
      </div>
    </AppShell>
  );
}

type Status = string | { text: string; tone: "ok" | "warn" | "muted" } | null;

function SettingsRow({
  icon: Icon,
  title,
  status,
  onClick
}: {
  icon: LucideIcon;
  title: string;
  status: Status;
  onClick: () => void;
}) {
  const text = typeof status === "string" ? status : status?.text ?? null;
  const tone = typeof status === "string" ? "muted" : status?.tone ?? "muted";
  return (
    <button
      type="button"
      onClick={onClick}
      className="focus-ring flex min-h-16 w-full items-center gap-3 border-t border-border px-3.5 py-3 text-left transition-colors duration-200 ease-out first:border-t-0 hover:bg-subtle"
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-subtle text-text-secondary">
        <Icon size={18} strokeWidth={1.6} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-label font-medium text-text-primary">{title}</span>
        {text === null ? (
          <span className="mt-1 block h-3 w-32 animate-pulse rounded bg-subtle" />
        ) : (
          <span
            className={cn(
              "block truncate text-list",
              tone === "ok" && "text-success",
              tone === "warn" && "text-warning",
              tone === "muted" && "text-text-secondary"
            )}
          >
            {text}
          </span>
        )}
      </span>
      <ChevronRight size={18} strokeWidth={1.6} className="shrink-0 text-text-tertiary" />
    </button>
  );
}

function archiveSummary(drive: ReturnType<typeof useDriveConnection>, pending: number): Status {
  if (drive.loading) return null;
  if (!drive.configured) return { text: "Not configured", tone: "warn" };
  const c = drive.connection;
  if (!c.connected) return { text: "Not connected", tone: "warn" };
  if (!c.rootFolderId) return { text: "Choose a folder to file into", tone: "warn" };
  if (c.lastSyncError) return { text: "Last sync failed", tone: "warn" };
  if (pending > 0) return { text: `${pending} receipt${pending === 1 ? "" : "s"} waiting · ${c.rootFolderName ?? "Drive"}`, tone: "warn" };
  return { text: `Up to date · folder ${c.rootFolderName ?? "Drive"}`, tone: "ok" };
}

function googleSignInSummary(value: GoogleSignInStatus | "error" | null): Status {
  if (value === null) return null;
  if (value === "error") return { text: "Could not load", tone: "warn" };
  if (value.linked) return { text: `Linked · ${value.email ?? "Google account"}`, tone: "ok" };
  return { text: "Not linked", tone: "muted" };
}

function connectorSummary(list: Connector[] | null): Status {
  if (list === null) return null;
  if (!list.length) return { text: "Could not load", tone: "warn" };
  const broken = list.filter((c) => c.connected && c.lastError);
  if (broken.length) return { text: `${broken.map((c) => c.name).join(", ")} needs reconnecting`, tone: "warn" };
  const on = list.filter((c) => c.connected);
  const off = list.filter((c) => !c.connected);
  if (!off.length) return { text: `All ${on.length} connected`, tone: "ok" };
  return { text: `${on.length} of ${list.length} connected · ${off.map((c) => c.name).join(", ")} not yet`, tone: "warn" };
}
