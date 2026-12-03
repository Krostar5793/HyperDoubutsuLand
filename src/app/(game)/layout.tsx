import { Stage } from "@/components/stage/Stage";
import { AuthGate } from "@/lib/session";

export default function GameLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGate>
      <Stage>{children}</Stage>
    </AuthGate>
  );
}
