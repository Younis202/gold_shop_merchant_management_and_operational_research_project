import { Shell } from "@/components/shell";
import { requireUser } from "@/lib/infra/auth";
import { getSettings, latestBoard, todayClosing } from "@/lib/infra/queries";
import type { DigitStyle } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [user, settings, board, closing] = await Promise.all([
    requireUser(),
    getSettings(),
    latestBoard(),
    todayClosing(),
  ]);
  return (
    <Shell
      userName={user.name}
      role={user.role}
      shopName={settings.shopName}
      digits={(settings.digitStyle as DigitStyle) ?? "arab"}
      closing={
        closing ? { closedAt: (closing.lockedAt ?? closing.createdAt).toISOString(), byName: closing.actor.name } : null
      }
      board={
        board
          ? {
              version: board.version,
              createdAt: board.createdAt.toISOString(),
              lines: board.lines.map((l) => ({
                karat: l.karat,
                sellPiastersPerGram: l.sellPiastersPerGram,
                buyPiastersPerGram: l.buyPiastersPerGram,
              })),
            }
          : null
      }
    >
      {children}
    </Shell>
  );
}
